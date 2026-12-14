"""
方法一：固定配时
=====================================================
四个方向平均分配绿灯时间，不随车流变化。
"""

from typing import Dict

from model import FIXED_PLAN, evaluate


def run(arrivals) -> Dict[str, object]:
    """对给定到达序列，直接评估固定配时方案。"""
    return {
        "plan": tuple(FIXED_PLAN),
        "F": evaluate(FIXED_PLAN, arrivals),
    }


if __name__ == "__main__":
    from model import SCENES, generate_arrivals, simulate

    for name, rates in SCENES.items():
        result = run(generate_arrivals(rates, 42))
        metrics = simulate(result["plan"], generate_arrivals(rates, 42))
        print(f"{name}: 配时={result['plan']}  "
              f"平均等待={metrics['D']:.1f}s  通行量={metrics['V']:.0f}辆/h")
