/* =========================================================================
 *  人工智能导论作业——8数码问题
 *  控制台版：BFS / DFS / IDDFS / 双向 BFS / A* / 贪心 / IDA* / 随机决策
 *
 *  作者：孙泽昊  软件学院
 *
 *  说明：
 *  1. 本文件是一个独立的 C++ 控制台程序，和网页版使用同样的八数码状态、
 *     目标状态、启发函数与统计口径。
 *  2. 目标状态固定为 123456780（0 表示空格）。
 *  3. 直接运行会依次测试三个内置题面；也可以把 9 个数字作为命令行参数，
 *     例如：eight_puzzle.exe 4 1 8 3 0 5 6 7 2
 *  4. 表中的“内存MB”是根据访问表、最大前沿和轨迹规模做的结构估算，
 *     不是进程的精确 WorkingSet；这样不同算法之间的相对大小更有意义。
 *  5. 代码中的关键步骤都写了中文注释，便于对照报告阅读。
 * ========================================================================= */

#include <algorithm>
#include <chrono>
#include <climits>
#include <cmath>
#include <cstdlib>
#include <functional>
#include <iomanip>
#include <iostream>
#include <limits>
#include <queue>
#include <random>
#include <sstream>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <vector>

#ifdef _WIN32
#include <windows.h>
#endif

using namespace std;

/* -------------------------------------------------------------------------
 * 基本常量与状态表示
 * ---------------------------------------------------------------------- */
const string GOAL = "123456780";   // 1 2 3 / 4 5 6 / 7 8 0
const int N = 3;

struct Move {
    string state;   // 走一步后的状态
    char dir;       // 空格移动方向：U/D/L/R
};

struct RunResult {
    string name;
    bool solved = false;
    bool optimal = false;
    int steps = -1;
    double ms = 0.0;
    long long expanded = 0;
    long long generated = 0;
    long long unique = 0;
    long long maxFrontier = 0;
    vector<string> path;
    string moves;
    string note;
    double memMB = 0.0;
};

static double elapsedMs(chrono::steady_clock::time_point t0) {
    auto t1 = chrono::steady_clock::now();
    return chrono::duration_cast<chrono::duration<double, milli>>(t1 - t0).count();
}

/* 把 9 个数字拼成字符串，0 用字符 '0' 表示；字符串长度固定为 9，便于哈希。 */
static string makeState(const vector<int>& a) {
    string s;
    s.reserve(9);
    for (int v : a) s.push_back(char('0' + v));
    return s;
}

static vector<int> toVector(const string& s) {
    vector<int> a(9);
    for (int i = 0; i < 9; ++i) a[i] = s[i] - '0';
    return a;
}

/* 生成当前状态的所有合法后继。 */
static vector<Move> getMoves(const string& s) {
    vector<Move> out;
    int z = int(s.find('0'));
    int r = z / N;
    int c = z % N;
    const int dr[4] = {-1, 1, 0, 0};
    const int dc[4] = {0, 0, -1, 1};
    const char dir[4] = {'U', 'D', 'L', 'R'};

    for (int k = 0; k < 4; ++k) {
        int nr = r + dr[k];
        int nc = c + dc[k];
        if (nr < 0 || nr >= N || nc < 0 || nc >= N) continue;
        int nz = nr * N + nc;
        string nxt = s;
        swap(nxt[z], nxt[nz]);       // 空格与相邻数字交换
        out.push_back({nxt, dir[k]});
    }
    return out;
}

/* -------------------------------------------------------------------------
 * 可解性判定
 * 3×3 八数码：去掉空格后，逆序数为偶数即可解。
 * ---------------------------------------------------------------------- */
static long long inversionCount(const string& s) {
    vector<int> a;
    for (char ch : s) {
        if (ch != '0') a.push_back(ch - '0');
    }
    long long inv = 0;
    for (size_t i = 0; i < a.size(); ++i) {
        for (size_t j = i + 1; j < a.size(); ++j) {
            if (a[i] > a[j]) ++inv;
        }
    }
    return inv;
}

static bool isSolvable(const string& s) {
    return inversionCount(s) % 2 == 0;
}

/* -------------------------------------------------------------------------
 * 三种启发函数
 * ---------------------------------------------------------------------- */
static void buildGoalPos(int pos[9]) {
    for (int i = 0; i < 9; ++i) pos[GOAL[i] - '0'] = i;
}

/* 曼哈顿距离：每个数字到目标位置的横向、纵向距离之和。 */
static int hManhattan(const string& s) {
    int pos[9];
    buildGoalPos(pos);
    int h = 0;
    for (int i = 0; i < 9; ++i) {
        int v = s[i] - '0';
        if (v == 0) continue;
        int gi = pos[v];
        h += abs(i / N - gi / N) + abs(i % N - gi % N);
    }
    return h;
}

/* 错位棋子数：有多少个数字不在目标位置。 */
static int hMisplaced(const string& s) {
    int h = 0;
    for (int i = 0; i < 9; ++i) {
        if (s[i] != '0' && s[i] != GOAL[i]) ++h;
    }
    return h;
}

/* 线性冲突：在曼哈顿距离上，对同一行/列中顺序相反的数字对追加 2 步。 */
static int hLinearConflict(const string& s) {
    int pos[9];
    buildGoalPos(pos);
    int h = hManhattan(s);

    // 行冲突
    for (int r = 0; r < N; ++r) {
        vector<int> cols;
        for (int c = 0; c < N; ++c) {
            int idx = r * N + c;
            int v = s[idx] - '0';
            if (v == 0) continue;
            if (pos[v] / N == r) cols.push_back(pos[v] % N);
        }
        for (size_t i = 0; i < cols.size(); ++i) {
            for (size_t j = i + 1; j < cols.size(); ++j) {
                if (cols[i] > cols[j]) h += 2;
            }
        }
    }

    // 列冲突
    for (int c = 0; c < N; ++c) {
        vector<int> rows;
        for (int r = 0; r < N; ++r) {
            int idx = r * N + c;
            int v = s[idx] - '0';
            if (v == 0) continue;
            if (pos[v] % N == c) rows.push_back(pos[v] / N);
        }
        for (size_t i = 0; i < rows.size(); ++i) {
            for (size_t j = i + 1; j < rows.size(); ++j) {
                if (rows[i] > rows[j]) h += 2;
            }
        }
    }
    return h;
}

enum HeuristicType { H_MANHATTAN, H_MISPLACED, H_LINEAR };

static int heuristic(const string& s, HeuristicType type) {
    switch (type) {
        case H_MISPLACED: return hMisplaced(s);
        case H_LINEAR: return hLinearConflict(s);
        case H_MANHATTAN:
        default: return hManhattan(s);
    }
}

/* -------------------------------------------------------------------------
 * 路径工具
 * ---------------------------------------------------------------------- */
static string movesFromPath(const vector<string>& path) {
    string moves;
    for (size_t i = 0; i + 1 < path.size(); ++i) {
        int from = int(path[i].find('0'));
        int to = int(path[i + 1].find('0'));
        if (to == from - N) moves.push_back('U');
        else if (to == from + N) moves.push_back('D');
        else if (to == from - 1) moves.push_back('L');
        else if (to == from + 1) moves.push_back('R');
        else moves.push_back('?');
    }
    return moves;
}

/* 沿 parent 从 goal 回溯到 start，再反转成 start -> goal。 */
static vector<string> buildPath(
    const unordered_map<string, pair<string, char>>& parent,
    const string& start,
    const string& goal
) {
    vector<string> rev;
    string cur = goal;
    while (true) {
        rev.push_back(cur);
        auto it = parent.find(cur);
        if (it == parent.end() || it->second.first.empty()) break;
        cur = it->second.first;
    }
    reverse(rev.begin(), rev.end());
    if (rev.empty() || rev.front() != start) return {};
    return rev;
}

/* 结构估算：访问表 + 最大前沿 + 基础开销。 */
static double estimateMB(long long unique, long long frontier) {
    double bytes = double(unique) * 64.0 + double(frontier) * 80.0 + 256.0 * 1024.0;
    return bytes / (1024.0 * 1024.0);
}

/* -------------------------------------------------------------------------
 * 1. BFS：队列逐层扩展，第一次生成目标就是最短解
 * ---------------------------------------------------------------------- */
static RunResult runBFS(const string& start) {
    RunResult r;
    r.name = "BFS";
    r.optimal = true;

    if (!isSolvable(start)) {
        r.note = "不可解";
        return r;
    }
    if (start == GOAL) {
        r.solved = true;
        r.steps = 0;
        r.path = {start};
        r.moves = "";
        r.note = "初始即目标";
        r.memMB = estimateMB(1, 1);
        return r;
    }

    auto t0 = chrono::steady_clock::now();
    queue<string> q;
    unordered_map<string, pair<string, char>> parent;
    q.push(start);
    parent[start] = {"", '\0'};

    while (!q.empty()) {
        string cur = q.front();
        q.pop();
        ++r.expanded;

        if (cur == GOAL) {
            r.path = buildPath(parent, start, GOAL);
            r.solved = !r.path.empty();
            r.steps = int(r.path.size()) - 1;
            r.moves = movesFromPath(r.path);
            break;
        }

        for (const Move& m : getMoves(cur)) {
            ++r.generated;
            if (parent.find(m.state) != parent.end()) continue;
            parent[m.state] = {cur, m.dir};
            if (m.state == GOAL) {
                r.path = buildPath(parent, start, GOAL);
                r.solved = !r.path.empty();
                r.steps = int(r.path.size()) - 1;
                r.moves = movesFromPath(r.path);
                q = queue<string>();   // 触发外层退出
                break;
            }
            q.push(m.state);
        }
        r.maxFrontier = max(r.maxFrontier, (long long)q.size());
    }

    r.ms = elapsedMs(t0);
    r.unique = (long long)parent.size();
    r.memMB = estimateMB(r.unique, r.maxFrontier);
    if (!r.solved) r.note = "未找到解";
    return r;
}

/* -------------------------------------------------------------------------
 * 2. DFS：栈 + 访问表；一条路走到底，不保证最短
 * ---------------------------------------------------------------------- */
static RunResult runDFS(const string& start) {
    RunResult r;
    r.name = "DFS";
    r.optimal = false;

    if (!isSolvable(start)) {
        r.note = "不可解";
        return r;
    }
    if (start == GOAL) {
        r.solved = true;
        r.steps = 0;
        r.path = {start};
        return r;
    }

    const int maxDepth = 60;
    auto t0 = chrono::steady_clock::now();
    struct Frame { string s; int g; };
    vector<Frame> st;
    unordered_set<string> visited;
    unordered_map<string, pair<string, char>> parent;

    st.push_back({start, 0});
    visited.insert(start);
    parent[start] = {"", '\0'};

    while (!st.empty()) {
        Frame cur = st.back();
        st.pop_back();
        ++r.expanded;

        if (cur.s == GOAL) {
            r.path = buildPath(parent, start, GOAL);
            r.solved = !r.path.empty();
            r.steps = int(r.path.size()) - 1;
            r.moves = movesFromPath(r.path);
            break;
        }
        if (cur.g >= maxDepth) continue;

        vector<Move> next = getMoves(cur.s);
        // 逆序压栈，让 U/D/L/R 中排在前面的方向先被处理。
        for (int i = int(next.size()) - 1; i >= 0; --i) {
            ++r.generated;
            const Move& m = next[i];
            if (visited.find(m.state) != visited.end()) continue;
            visited.insert(m.state);
            parent[m.state] = {cur.s, m.dir};
            st.push_back({m.state, cur.g + 1});
            if (m.state == GOAL) {
                r.path = buildPath(parent, start, GOAL);
                r.solved = !r.path.empty();
                r.steps = int(r.path.size()) - 1;
                r.moves = movesFromPath(r.path);
                st.clear();
                break;
            }
        }
        r.maxFrontier = max(r.maxFrontier, (long long)st.size());
    }

    r.ms = elapsedMs(t0);
    r.unique = (long long)visited.size();
    r.memMB = estimateMB(r.unique, r.maxFrontier);
    r.note = r.solved ? "非最优（深度上限60）" : "达到深度上限/未找到";
    return r;
}

/* -------------------------------------------------------------------------
 * 3. IDDFS：不断增加深度上限，反复做 DFS；最优但会重复扩展
 * ---------------------------------------------------------------------- */
static RunResult runIDDFS(const string& start) {
    RunResult r;
    r.name = "IDDFS";
    r.optimal = true;

    if (!isSolvable(start)) {
        r.note = "不可解";
        return r;
    }
    if (start == GOAL) {
        r.solved = true;
        r.steps = 0;
        r.path = {start};
        return r;
    }

    const int maxDepth = 31;
    const long long nodeLimit = 1500000;
    const double timeLimitMs = 10000.0;
    auto t0 = chrono::steady_clock::now();
    vector<string> path;
    bool found = false;
    bool aborted = false;
    long long lastUnique = 0;

    for (int limit = 0; limit <= maxDepth && !found && !aborted; ++limit) {
        unordered_map<string, int> bestDepth;
        path.clear();
        path.push_back(start);

        function<bool(const string&, int)> dfs = [&](const string& s, int g) -> bool {
            if (found) return true;
            ++r.expanded;
            if (s == GOAL) {
                found = true;
                return true;
            }
            if (g >= limit) return false;

            auto it = bestDepth.find(s);
            if (it != bestDepth.end() && it->second <= g) return false;
            bestDepth[s] = g;

            if (r.expanded > nodeLimit || elapsedMs(t0) > timeLimitMs) {
                aborted = true;
                return false;
            }

            for (const Move& m : getMoves(s)) {
                ++r.generated;
                path.push_back(m.state);
                if (dfs(m.state, g + 1)) return true;
                path.pop_back();
                if (found || aborted) return false;
            }
            r.maxFrontier = max(r.maxFrontier, (long long)path.size());
            return false;
        };

        dfs(start, 0);
        lastUnique = (long long)bestDepth.size();
        if (found) {
            r.path = path;
            r.solved = true;
            r.steps = int(r.path.size()) - 1;
            r.moves = movesFromPath(r.path);
        }
    }

    r.ms = elapsedMs(t0);
    r.unique = lastUnique;
    r.memMB = estimateMB(r.unique, r.maxFrontier);
    if (!r.solved) r.note = aborted ? "达到节点/时间上限" : "未找到解";
    return r;
}

/* -------------------------------------------------------------------------
 * 4. 双向 BFS：从起点和目标同时扩展，在中间相遇
 * ---------------------------------------------------------------------- */
static RunResult runBiBFS(const string& start) {
    RunResult r;
    r.name = "Bi-BFS";
    r.optimal = true;

    if (!isSolvable(start)) {
        r.note = "不可解";
        return r;
    }
    if (start == GOAL) {
        r.solved = true;
        r.steps = 0;
        r.path = {start};
        return r;
    }

    auto t0 = chrono::steady_clock::now();
    unordered_map<string, string> fParent, bParent;
    vector<string> fq, bq;
    size_t fh = 0, bh = 0;

    fParent[start] = "";
    bParent[GOAL] = "";
    fq.push_back(start);
    bq.push_back(GOAL);

    string meet;
    while (fh < fq.size() && bh < bq.size() && meet.empty()) {
        bool forward = (fq.size() - fh) <= (bq.size() - bh);
        if (forward) {
            string cur = fq[fh++];
            ++r.expanded;
            for (const Move& m : getMoves(cur)) {
                ++r.generated;
                if (fParent.find(m.state) == fParent.end()) {
                    fParent[m.state] = cur;
                    fq.push_back(m.state);
                }
                if (bParent.find(m.state) != bParent.end()) {
                    meet = m.state;
                    break;
                }
            }
        } else {
            string cur = bq[bh++];
            ++r.expanded;
            for (const Move& m : getMoves(cur)) {
                ++r.generated;
                if (bParent.find(m.state) == bParent.end()) {
                    bParent[m.state] = cur;
                    bq.push_back(m.state);
                }
                if (fParent.find(m.state) != fParent.end()) {
                    meet = m.state;
                    break;
                }
            }
        }
        r.maxFrontier = max(r.maxFrontier, (long long)(fq.size() - fh + bq.size() - bh));
    }

    if (!meet.empty()) {
        vector<string> head, tail;
        string k = meet;
        while (true) {
            head.push_back(k);
            if (k == start) break;
            auto it = fParent.find(k);
            if (it == fParent.end() || it->second.empty()) break;
            k = it->second;
        }
        reverse(head.begin(), head.end());

        if (meet != GOAL) {
            k = meet;
            while (k != GOAL) {
                auto it = bParent.find(k);
                if (it == bParent.end() || it->second.empty()) break;
                k = it->second;
                tail.push_back(k);
            }
        }

        r.path = head;
        r.path.insert(r.path.end(), tail.begin(), tail.end());
        if (!r.path.empty() && r.path.back() == GOAL) {
            r.solved = true;
            r.steps = int(r.path.size()) - 1;
            r.moves = movesFromPath(r.path);
        }
    }

    r.ms = elapsedMs(t0);
    r.unique = (long long)(fParent.size() + bParent.size());
    r.memMB = estimateMB(r.unique, r.maxFrontier);
    if (!r.solved) r.note = "未找到解";
    return r;
}

/* -------------------------------------------------------------------------
 * 5. A* / 加权 A*：f = g + weight * h
 * ---------------------------------------------------------------------- */
struct PQNode {
    double f;
    int g;
    string s;
};

struct PQCompare {
    bool operator()(const PQNode& a, const PQNode& b) const {
        if (a.f != b.f) return a.f > b.f;
        return a.g < b.g;      // A*：f 相同时优先走得更深的节点，通常更快接近目标
    }
};

struct GreedyCompare {
    bool operator()(const PQNode& a, const PQNode& b) const {
        if (a.f != b.f) return a.f > b.f;
        return a.g > b.g;      // 贪心：h 相同时优先 g 较小，避免无谓绕远
    }
};

static RunResult runAStar(
    const string& start,
    HeuristicType type,
    const string& name,
    double weight
) {
    RunResult r;
    r.name = name;
    r.optimal = fabs(weight - 1.0) < 1e-9;

    if (!isSolvable(start)) {
        r.note = "不可解";
        return r;
    }
    if (start == GOAL) {
        r.solved = true;
        r.steps = 0;
        r.path = {start};
        return r;
    }

    auto t0 = chrono::steady_clock::now();
    priority_queue<PQNode, vector<PQNode>, PQCompare> open;
    unordered_map<string, int> gScore;
    unordered_map<string, pair<string, char>> parent;

    gScore[start] = 0;
    open.push({weight * heuristic(start, type), 0, start});
    parent[start] = {"", '\0'};

    while (!open.empty()) {
        PQNode cur = open.top();
        open.pop();

        auto itg = gScore.find(cur.s);
        if (itg == gScore.end() || itg->second != cur.g) continue; // 过期节点
        ++r.expanded;

        if (cur.s == GOAL) {
            r.path = buildPath(parent, start, GOAL);
            r.solved = !r.path.empty();
            r.steps = int(r.path.size()) - 1;
            r.moves = movesFromPath(r.path);
            break;
        }

        for (const Move& m : getMoves(cur.s)) {
            ++r.generated;
            int ng = cur.g + 1;
            auto it = gScore.find(m.state);
            if (it != gScore.end() && ng >= it->second) continue;
            gScore[m.state] = ng;
            parent[m.state] = {cur.s, m.dir};
            double nf = ng + weight * heuristic(m.state, type);
            open.push({nf, ng, m.state});
        }
        r.maxFrontier = max(r.maxFrontier, (long long)open.size());
    }

    r.ms = elapsedMs(t0);
    r.unique = (long long)gScore.size();
    r.memMB = estimateMB(r.unique, r.maxFrontier);
    if (!r.solved) r.note = "未找到解";
    else if (!r.optimal) r.note = "加权，非最优";
    return r;
}

/* -------------------------------------------------------------------------
 * 6. 贪心最佳优先：只按 h 排序，不保证最优
 * ---------------------------------------------------------------------- */
static RunResult runGreedy(const string& start, HeuristicType type) {
    RunResult r;
    r.name = "Greedy";
    r.optimal = false;

    if (!isSolvable(start)) {
        r.note = "不可解";
        return r;
    }
    if (start == GOAL) {
        r.solved = true;
        r.steps = 0;
        r.path = {start};
        return r;
    }

    auto t0 = chrono::steady_clock::now();
    priority_queue<PQNode, vector<PQNode>, GreedyCompare> open;
    unordered_set<string> closed;
    unordered_map<string, pair<string, char>> parent;

    open.push({double(heuristic(start, type)), 0, start});
    parent[start] = {"", '\0'};

    while (!open.empty()) {
        PQNode cur = open.top();
        open.pop();
        if (closed.find(cur.s) != closed.end()) continue;
        closed.insert(cur.s);
        ++r.expanded;

        if (cur.s == GOAL) {
            r.path = buildPath(parent, start, GOAL);
            r.solved = !r.path.empty();
            r.steps = int(r.path.size()) - 1;
            r.moves = movesFromPath(r.path);
            break;
        }

        for (const Move& m : getMoves(cur.s)) {
            ++r.generated;
            if (closed.find(m.state) != closed.end()) continue;
            parent[m.state] = {cur.s, m.dir};
            open.push({double(heuristic(m.state, type)), cur.g + 1, m.state});
        }
        r.maxFrontier = max(r.maxFrontier, (long long)open.size());
    }

    r.ms = elapsedMs(t0);
    r.unique = (long long)closed.size();
    r.memMB = estimateMB(r.unique, r.maxFrontier);
    if (!r.solved) r.note = "未找到解";
    else r.note = "非最优";
    return r;
}

/* -------------------------------------------------------------------------
 * 7. IDA*：以 f 值为阈值，反复做深度优先搜索，适合省内存场景
 * ---------------------------------------------------------------------- */
static RunResult runIDAStar(const string& start, HeuristicType type) {
    RunResult r;
    r.name = "IDA*";
    r.optimal = true;

    if (!isSolvable(start)) {
        r.note = "不可解";
        return r;
    }
    if (start == GOAL) {
        r.solved = true;
        r.steps = 0;
        r.path = {start};
        return r;
    }

    const long long nodeLimit = 1500000;
    const double timeLimitMs = 10000.0;
    auto t0 = chrono::steady_clock::now();
    int bound = heuristic(start, type);
    bool found = false;
    bool aborted = false;
    vector<string> path;
    long long lastUnique = 0;

    while (bound < INT_MAX && !found && !aborted) {
        unordered_map<string, int> bestG;
        int nextBound = INT_MAX;
        path.clear();
        path.push_back(start);

        function<bool(const string&, int)> dfs = [&](const string& s, int g) -> bool {
            if (found) return true;
            ++r.expanded;
            int h = heuristic(s, type);
            int f = g + h;
            if (f > bound) {
                nextBound = min(nextBound, f);
                return false;
            }
            if (s == GOAL) {
                found = true;
                return true;
            }
            auto it = bestG.find(s);
            if (it != bestG.end() && it->second <= g) return false;
            bestG[s] = g;

            if (r.expanded > nodeLimit || elapsedMs(t0) > timeLimitMs) {
                aborted = true;
                return false;
            }

            for (const Move& m : getMoves(s)) {
                ++r.generated;
                path.push_back(m.state);
                if (dfs(m.state, g + 1)) return true;
                path.pop_back();
                if (found || aborted) return false;
            }
            r.maxFrontier = max(r.maxFrontier, (long long)path.size());
            return false;
        };

        dfs(start, 0);
        lastUnique = (long long)bestG.size();
        if (found) {
            r.path = path;
            r.solved = true;
            r.steps = int(r.path.size()) - 1;
            r.moves = movesFromPath(r.path);
        } else {
            if (nextBound == INT_MAX) break;
            bound = nextBound;
        }
    }

    r.ms = elapsedMs(t0);
    r.unique = lastUnique;
    r.memMB = estimateMB(r.unique, r.maxFrontier);
    if (!r.solved) r.note = aborted ? "达到节点/时间上限" : "未找到解";
    return r;
}

/* -------------------------------------------------------------------------
 * 8. 随机决策：每次随机打乱合法走法，再按深度优先扩展
 * ---------------------------------------------------------------------- */
static RunResult runRandom(const string& start) {
    RunResult r;
    r.name = "Random";
    r.optimal = false;

    if (!isSolvable(start)) {
        r.note = "不可解";
        return r;
    }
    if (start == GOAL) {
        r.solved = true;
        r.steps = 0;
        r.path = {start};
        return r;
    }

    const int maxDepth = 80;
    const long long nodeLimit = 400000;
    const double timeLimitMs = 5000.0;
    auto t0 = chrono::steady_clock::now();
    mt19937 rng(2026);       // 固定种子，便于复现实验；每次可用不同种子观察波动

    struct Frame { string s; int g; };
    vector<Frame> st;
    unordered_set<string> visited;
    unordered_map<string, pair<string, char>> parent;

    st.push_back({start, 0});
    visited.insert(start);
    parent[start] = {"", '\0'};

    while (!st.empty()) {
        Frame cur = st.back();
        st.pop_back();
        ++r.expanded;

        if (cur.s == GOAL) {
            r.path = buildPath(parent, start, GOAL);
            r.solved = !r.path.empty();
            r.steps = int(r.path.size()) - 1;
            r.moves = movesFromPath(r.path);
            break;
        }
        if (cur.g >= maxDepth) continue;
        if (r.expanded > nodeLimit || elapsedMs(t0) > timeLimitMs) {
            r.note = "达到节点/时间上限";
            break;
        }

        vector<Move> next = getMoves(cur.s);
        shuffle(next.begin(), next.end(), rng); // 随机决策的核心

        for (int i = int(next.size()) - 1; i >= 0; --i) {
            ++r.generated;
            const Move& m = next[i];
            if (visited.find(m.state) != visited.end()) continue;
            visited.insert(m.state);
            parent[m.state] = {cur.s, m.dir};
            st.push_back({m.state, cur.g + 1});
            if (m.state == GOAL) {
                r.path = buildPath(parent, start, GOAL);
                r.solved = !r.path.empty();
                r.steps = int(r.path.size()) - 1;
                r.moves = movesFromPath(r.path);
                st.clear();
                break;
            }
        }
        r.maxFrontier = max(r.maxFrontier, (long long)st.size());
    }

    r.ms = elapsedMs(t0);
    r.unique = (long long)visited.size();
    r.memMB = estimateMB(r.unique, r.maxFrontier);
    if (!r.solved && r.note.empty()) r.note = "未找到解";
    else if (r.solved) r.note = "非最优";
    return r;
}

/* -------------------------------------------------------------------------
 * 运行全部算法
 * ---------------------------------------------------------------------- */
static vector<RunResult> runAll(const string& start) {
    vector<RunResult> out;
    out.push_back(runBFS(start));
    out.push_back(runDFS(start));
    out.push_back(runIDDFS(start));
    out.push_back(runBiBFS(start));
    out.push_back(runAStar(start, H_MANHATTAN, "A* Manhattan", 1.0));
    out.push_back(runAStar(start, H_MISPLACED, "A* Misplaced", 1.0));
    out.push_back(runAStar(start, H_LINEAR, "A* Linear", 1.0));
    out.push_back(runGreedy(start, H_MANHATTAN));
    out.push_back(runIDAStar(start, H_LINEAR));
    out.push_back(runRandom(start));
    // 加权 A*：w 越大越偏向 h，通常更快但可能不是最优
    out.push_back(runAStar(start, H_MANHATTAN, "WA* 1.5", 1.5));
    out.push_back(runAStar(start, H_MANHATTAN, "WA* 2.0", 2.0));
    return out;
}

/* -------------------------------------------------------------------------
 * 输出
 * ---------------------------------------------------------------------- */
static string fit(const string& s, size_t w) {
    if (s.size() >= w) return s;
    return s + string(w - s.size(), ' ');
}

static void printTable(const vector<RunResult>& rows) {
    cout << "\n//----------------------------------------------------------------------------\n";
    cout << "算法\t\t步数\t耗时ms\t展开\t生成\t内存MB\t性质\n";
    cout << "----------------------------------------------------------------------------\n";
    for (const RunResult& r : rows) {
        cout << fit(r.name, 14)
             << setw(6) << (r.solved ? to_string(r.steps) : "-")
             << setw(9) << fixed << setprecision(2) << r.ms
             << setw(9) << r.expanded
             << setw(9) << r.generated
             << setw(9) << fixed << setprecision(2) << r.memMB
             << "  " << (r.note.empty() ? (r.optimal ? "最优" : "非最优") : r.note)
             << "\n";
    }
    cout << "----------------------------------------------------------------------------\n";
}

static void printState(const string& s) {
    for (int r = 0; r < 3; ++r) {
        for (int c = 0; c < 3; ++c) {
            char ch = s[r * 3 + c];
            cout << (ch == '0' ? '.' : ch);
            if (c < 2) cout << ' ';
        }
        cout << "\n";
    }
}

static void printBestPath(const vector<RunResult>& rows) {
    const RunResult* best = nullptr;
    for (const RunResult& r : rows) {
        if (!r.solved) continue;
        if (best == nullptr || (r.optimal && !best->optimal) ||
            (r.optimal == best->optimal && r.steps < best->steps)) {
            best = &r;
        }
    }
    if (best == nullptr) return;
    cout << "\n最短解示例（" << best->name << "，步数 " << best->steps << "）\n";
    cout << "操作序列（空格移动方向）：" << best->moves << "\n";
    for (size_t i = 0; i < best->path.size(); ++i) {
        cout << "Step " << i << ":\n";
        printState(best->path[i]);
    }
}

static bool validPermutation(const vector<int>& a) {
    if (a.size() != 9) return false;
    vector<int> b = a;
    sort(b.begin(), b.end());
    for (int i = 0; i < 9; ++i) if (b[i] != i) return false;
    return true;
}

static void runCase(const string& label, const string& start, int expected) {
    cout << "\n============================================================\n";
    cout << "题面：" << label << "   状态：" << start;
    if (expected >= 0) cout << "   已知最短步数：" << expected;
    cout << "\n============================================================\n";

    vector<int> a = toVector(start);
    cout << "初始棋盘：\n";
    printState(start);
    cout << "逆序数：" << inversionCount(start)
         << "（" << (isSolvable(start) ? "可解" : "不可解") << "）\n";

    if (!isSolvable(start)) {
        cout << "该局面无解，跳过搜索。\n";
        return;
    }

    vector<RunResult> rows = runAll(start);
    printTable(rows);
    printBestPath(rows);
    cout << "\n注：内存MB为访问表/前沿/轨迹的结构估算，不是进程精确内存。\n";
}

int main(int argc, char** argv) {
#ifdef _WIN32
    SetConsoleOutputCP(CP_UTF8);   // 让控制台正确显示中文和制表符
#endif
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    cout << "人工智能导论作业——8数码问题  C++ 控制台版\n";
    cout << "作者：孙泽昊 软件学院\n";
    cout << "目标状态：123456780（0 表示空格）\n";

    vector<pair<string, string>> cases;
    if (argc == 10) {
        vector<int> a(9);
        for (int i = 0; i < 9; ++i) a[i] = atoi(argv[i + 1]);
        if (!validPermutation(a)) {
            cout << "输入必须是 0~8 的一个排列。\n";
            return 1;
        }
        cases.push_back({"自定义题面", makeState(a)});
    } else {
        // 三个内置题面：2 步、22 步、31 步，分别观察小、中、大搜索空间
        cases.push_back({"easy-2", "123456078"});
        cases.push_back({"medium-22", "418305672"});
        cases.push_back({"hard-31", "867254301"});
    }

    for (const auto& item : cases) {
        int expected = -1;
        if (item.first == "easy-2") expected = 2;
        if (item.first == "medium-22") expected = 22;
        if (item.first == "hard-31") expected = 31;
        runCase(item.first, item.second, expected);
    }

    cout << "\n全部测试完成。\n";
    return 0;
}
