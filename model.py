# -*- coding: utf-8 -*-
"""
公共模型模块
=====================================================
存放三个算法共用的数据定义与仿真函数，本模块不含任何优化算法：
  - 交通场景与信号参数
  - 线性同余随机数发生器（保证可复现、算法间公平对照）
  - 车辆到达生成、信号相位、离散时间排队仿真
  - 适应度评估与个体约束工具

算法实现见：fixed_timing.py / standard_ga.py / improved_ga.py
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Sequence, Tuple

# ---------------------------------------------------------------------
# 一、场景与参数
# ---------------------------------------------------------------------

DIRECTIONS = ("北", "东", "南", "西")

# 场景 -> 四方向小时流量(辆/h)，每秒到达概率 = 流量 / 3600
SCENES: Dict[str, Tuple[int, int, int, int]] = {
    "普通时段": (360, 360, 360, 360),
    "早高峰":   (650, 220, 590, 240),
    "不均衡":   (800, 230, 250, 220),
}

CYCLE = 100                          # 信号周期 C (s)
YELLOW = 2                           # 黄灯 (s)
ALL_RED = 1                          # 全红 (s)
PHASE_LOSS = YELLOW + ALL_RED        # 每相位损失 theta_i = 3 s
TOTAL_LOSS = 4 * PHASE_LOSS          # 周期总损失 L = 12 s
TOTAL_GREEN = CYCLE - TOTAL_LOSS     # 绿灯总和 = C - L = 88 s
G_MIN, G_MAX = 8, 48                 # g_min, g_max (s)
FIXED_PLAN = (22, 22, 22, 22)        # 固定配时

SIM_SECONDS = 600                    # 仿真时长 (s)
DEPART_INTERVAL = 2                  # 绿灯每 2 秒放行 1 辆
W1, W2, W3 = 0.5, 0.3, 0.02          # 目标函数权重

SEEDS = (17, 38, 59)                 # 对照实验固定种子
POPULATION_SIZE = 16                 # 种群规模
GENERATIONS = 28                     # 最大迭代代数


# ---------------------------------------------------------------------
# 二、随机数发生器
# ---------------------------------------------------------------------

class LCG:
    """32 位线性同余：state = (1664525*state + 1013904223) mod 2^32。"""

    def __init__(self, seed: int) -> None:
        self.state = seed & 0xFFFFFFFF

    def random(self) -> float:
        self.state = (1664525 * self.state + 1013904223) & 0xFFFFFFFF
        return self.state / 4294967296.0

    def randint(self, high: int) -> int:
        return int(self.random() * high)


# ---------------------------------------------------------------------
# 三、相位与车辆
# ---------------------------------------------------------------------

@dataclass(frozen=True)
class Phase:
    """信号相位 C_i = (g_i, R_i, q_i, theta_i)。"""
    index: int      # i
    green: int      # g_i 绿灯时间
    red: int        # R_i 红灯时间
    flow: int       # q_i 到达率(辆/h)
    loss: int       # theta_i 损失时间(s)


def make_phases(plan: Sequence[int], rates: Sequence[int]) -> List[Phase]:
    return [
        Phase(i, int(plan[i]), CYCLE - int(plan[i]), int(rates[i]), PHASE_LOSS)
        for i in range(4)
    ]


class Vehicle:
    """一辆车：到达时刻、离开时刻、所在方向。"""
    __slots__ = ("arrival", "departure", "direction")

    def __init__(self, arrival: int, direction: int) -> None:
        self.arrival = arrival
        self.departure = -1
        self.direction = direction


def generate_arrivals(rates: Sequence[int], seed: int,
                      seconds: int = SIM_SECONDS) -> List[List[List[Vehicle]]]:
    """按各方向流量独立抽样，生成每秒每方向到达的车辆。
    返回 arrivals[t][i] = 第 t 秒到达方向 i 的车辆列表。"""
    rng = LCG(seed)
    arrivals: List[List[List[Vehicle]]] = []
    for t in range(seconds):
        row: List[List[Vehicle]] = [[] for _ in range(4)]
        for i in range(4):
            if rng.random() < rates[i] / 3600.0:
                row[i].append(Vehicle(t, i))
        arrivals.append(row)
    return arrivals


def signal_state(plan: Sequence[int], t: int) -> Tuple[int, int]:
    """第 t 秒的信号 (相位, 灯色)，灯色 2=绿 1=黄 0=红。
    每相位占 g_i+3 秒：绿 g_i → 黄 2 → 全红 1，四周共 100 秒。"""
    k = t % CYCLE
    for i, green in enumerate(plan):
        if k < green + PHASE_LOSS:
            if k < green:
                return i, 2
            if k < green + YELLOW:
                return i, 1
            return i, 0
        k -= green + PHASE_LOSS
    return 0, 0


# ---------------------------------------------------------------------
# 四、仿真与评估
# ---------------------------------------------------------------------

def simulate(plan: Sequence[int], arrivals: Sequence[Sequence[Sequence[Vehicle]]],
             seconds: int = SIM_SECONDS) -> Dict[str, float]:
    """离散时间排队仿真：到达 → 排队 → 绿灯放行，返回各项指标。"""
    queues: List[List[Vehicle]] = [[], [], [], []]
    waiting_sum = 0.0
    arrived = 0
    departed = 0
    queue_sum = 0
    max_queue = 0

    for t, arrivals_now in enumerate(arrivals):
        for i, vehicles in enumerate(arrivals_now):
            for vehicle in vehicles:
                queues[i].append(vehicle)
                arrived += 1

        phase, light = signal_state(plan, t)
        if light == 2 and t % DEPART_INTERVAL == 0 and queues[phase]:
            vehicle = queues[phase].pop(0)
            vehicle.departure = t
            departed += 1
            waiting_sum += t - vehicle.arrival

        total_now = 0
        for i in range(4):
            q = len(queues[i])
            total_now += q
            if q > max_queue:
                max_queue = q
        queue_sum += total_now

    # 仿真结束时仍在排队的车辆，等待时间计到末尾
    for i in range(4):
        for vehicle in queues[i]:
            waiting_sum += seconds - vehicle.arrival

    D = waiting_sum / max(1, arrived)          # 平均等待时间 (s/辆)
    A = queue_sum / (4 * seconds)              # 平均排队长度 (辆)
    V = departed * 3600 / seconds              # 通行量 (辆/h)
    F = W1 * D + W2 * max_queue - W3 * V       # 目标函数
    return {"D": D, "A": A, "Q": max_queue, "V": V, "F": F,
            "arrived": arrived, "departed": departed}


def evaluate(plan: Sequence[int], arrivals: Sequence[Sequence[Sequence[Vehicle]]]) -> float:
    """适应度：目标函数 F"""
    return simulate(plan, arrivals)["F"]


# ---------------------------------------------------------------------
# 五、个体约束工具
# ---------------------------------------------------------------------

def is_feasible(plan: Sequence[int]) -> bool:
    """检查约束：g_min <= g_i <= g_max 且 sum(g_i) = C - L。"""
    return all(G_MIN <= g <= G_MAX for g in plan) and sum(plan) == TOTAL_GREEN


def random_feasible_plan(rng: LCG) -> List[int]:
    """生成随机可行个体：从 (g_min,)*4 出发随机分配剩余绿灯时间。"""
    plan = [G_MIN] * 4
    added = 0
    while added < TOTAL_GREEN - 4 * G_MIN:
        i = rng.randint(4)
        if plan[i] < G_MAX:
            plan[i] += 1
            added += 1
    return plan


def repair_plan(plan: List[int], rng: LCG) -> List[int]:
    """可行解修复：裁剪到 [g_min, g_max]，再调整总和到 C - L。"""
    plan = [max(G_MIN, min(G_MAX, g)) for g in plan]
    diff = TOTAL_GREEN - sum(plan)
    while diff != 0:
        i = rng.randint(4)
        delta = 1 if diff > 0 else -1
        if G_MIN <= plan[i] + delta <= G_MAX:
            plan[i] += delta
            diff -= delta
    return plan
