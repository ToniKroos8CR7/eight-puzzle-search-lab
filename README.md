# eight-puzzle-search-lab

八数码 / 十五数码搜索算法可视化实验。用原生 HTML、CSS、JavaScript 实现网页版，并提供一个带中文注释的 C++ 控制台版，用于对比 BFS、DFS、A*、IDA*、双向 BFS、贪心与随机决策等搜索策略。

在线演示：<https://tonikroos8cr7.github.io/eight-puzzle-search-lab/>

![界面预览](docs/preview.png)

## 功能

- 3×3 八数码 / 4×4 十五数码
- 随机生成可解题目、无解样例、手动输入局面
- 逆序数可解性判定
- 搜索算法：
  - 广度优先搜索 BFS
  - 深度优先搜索 DFS
  - 迭代加深搜索 IDDFS
  - 双向广度优先搜索
  - A* 启发式搜索
  - 贪心最佳优先搜索
  - IDA* 迭代加深 A*
  - 随机决策搜索
- A* 的三种启发函数：
  - 曼哈顿距离
  - 错位棋子数
  - 线性冲突
- 指标：扩展节点、生成节点、最大前沿、耗时、估算内存、路径长度
- 解法逐帧播放、搜索轨迹抽样回放、全屏回放
- 同一题面下的算法对比表与对数条形图
- 31 步最长链挑战
- 独立的 C++ 控制台实现与运行结果

## 快速开始

### 网页版

直接双击 `web/index.html`，不需要安装依赖，也不需要启动服务器。

建议使用较新的 Chrome / Edge。页面通过 `file://` 离线运行。

### C++ 控制台版

```bash
cd cpp
g++ -std=c++14 -O2 -static -static-libgcc -static-libstdc++ \
    -finput-charset=UTF-8 -fexec-charset=UTF-8 \
    -o eight_puzzle.exe eight_puzzle.cpp
./eight_puzzle.exe
```

也可以指定题面：

```bash
eight_puzzle.exe 4 1 8 3 0 5 6 7 2
```

C++ 源码中的关键步骤都有中文注释。若使用 Dev-C++ 5.11 打开出现中文乱码，请查看 [`cpp/README.md`](cpp/README.md) 中的说明（文件为 UTF-8 with BOM）。

## 算法一览

| 算法 | 最优性 | 特点 |
|---|---|---|
| BFS | 是 | 稳定，前沿增长快 |
| DFS | 否 | 路径质量差，但实现简单 |
| IDDFS | 是 | 省内存，反复扩展浅层节点 |
| 双向 BFS | 是 | 从两端搜索，显著压缩前沿 |
| A* | 可采纳 h 时最优 | 启发函数越准，扩展越少 |
| 贪心 | 否 | 只看 h，快但可能绕远 |
| IDA* | 可采纳 h 时最优 | O(d) 内存，适合十五数码 |
| 随机决策 | 否 | 无信息基线，结果波动大 |

## 项目结构

```text
.
├── web/                 网页版
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   ├── core.js          搜索算法内核
│   └── README.txt
├── cpp/                 C++ 控制台版
│   ├── eight_puzzle.cpp
│   ├── README.md
│   ├── console_results.md
│   ├── console_results.txt
│   └── console_one_step.txt
├── tests/               搜索内核测试与实验页
│   ├── harness.html
│   └── experiments.html
├── docs/
│   └── preview.png
└── README.md
```

## 一个 22 步题面的结果

题面：

```text
4 1 8
3 0 5
6 7 2
```

目标：

```text
1 2 3
4 5 6
7 8 0
```

| 算法 | 路径 | 扩展节点 | 耗时/ms | 内存/MB |
|---|---:|---:|---:|---:|
| BFS | 22 | 99,548 | 82.2 | 4.85 |
| 双向 BFS | 22 | 1,323 | 1.6 | 0.38 |
| A*（线性冲突） | 22 | 198 | 1.0 | 0.29 |
| A*（曼哈顿） | 22 | 377 | 0.7 | 0.31 |
| A*（错位数） | 22 | 9,149 | 13.1 | 0.95 |
| 贪心 | 34 | 124 | 0.3 | 0.28 |
| IDA* | 22 | 1,372 | 1.8 | 0.29 |
| IDDFS | 22 | 1,008,006 | 483.7 | 2.03 |
| DFS | 46 | 78,573 | 46.1 | 2.38 |
| 随机决策 | 78 | 71,709 | 36.5 | 2.20 |

> 时间为同一台计算机上的单次墙钟时间；内存为访问表、最大前沿与轨迹规模的结构估算，不是进程精确内存。

## 说明

- 网页版和 C++ 控制台版是两套独立实现，目标判断时机与生成节点统计口径略有不同，节点数可能存在差异。
- 4×4 模式下 BFS 很快会达到资源上限，建议使用 A*（线性冲突）或 IDA*。
- 31 步最长链题面：`8 6 7 / 2 5 4 / 3 0 1`（0 表示空格）。

## 作者

孙泽昊 · 软件学院 · 南开大学

GitHub: [@ToniKroos8CR7](https://github.com/ToniKroos8CR7)
