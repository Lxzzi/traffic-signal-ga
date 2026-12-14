# -*- coding: utf-8 -*-
"""
收敛曲线绘图：用 matplotlib 弹出原生 Figure 窗口。
与别的项目一样，直接 import matplotlib.pyplot as plt。

用法：
    python plot_curves.py data.json     # 读 JSON 数据并弹窗
也可被 main.py 直接 import 并调用 draw()。
"""
import json
import sys

import matplotlib
matplotlib.rcParams["font.sans-serif"] = ["SimHei", "Microsoft YaHei", "DejaVu Sans"]
matplotlib.rcParams["axes.unicode_minus"] = False
import matplotlib.pyplot as plt


def draw(plot_data, show=True):
    """plot_data: [(场景名, 标准GA history, 改进GA history), ...]"""
    for scene, std, imp in plot_data:
        fig, ax = plt.subplots(figsize=(7.2, 5.0))
        ax.set_title(f"{scene} 收敛曲线（标准GA vs 改进GA）")
        ax.set_xlabel("进化代数（代）")
        ax.set_ylabel("最优适应度 F")
        ax.plot(range(len(std)), std, color="#1f77b4", label="标准GA")
        ax.plot(range(len(imp)), imp, color="#ff7f0e", label="改进GA")
        ax.legend(loc="upper right")
        fig.tight_layout()
    if show:
        plt.show()
    return plt


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8") as f:
        data = json.load(f)
    draw([(item[0], item[1], item[2]) for item in data])
