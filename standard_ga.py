"""
方法二：标准遗传算法（原始算法）
=====================================================
特点（与改进 GA 的区别）：
  - 交叉概率固定 0.75
  - 变异概率固定 0.24
  - 不保留精英：最优个体可能被交叉/变异破坏
  - 不做可行解修复：越界或周期失衡的子代用可行父代替换
"""

from typing import Dict, Sequence, List

from model import (
    LCG, FIXED_PLAN, is_feasible, random_feasible_plan,
    evaluate, POPULATION_SIZE, GENERATIONS,
)

P_CROSS = 0.75   # 交叉概率
P_MUTATE = 0.24  # 变异概率


def run(arrivals, seed: int, *, means=None) -> Dict[str, object]:

    rng = LCG(seed)
    cache: Dict[tuple, float] = {}

    def fitness(individual: Sequence[int]) -> float:
        key = tuple(individual)
        if key not in cache:
            cache[key] = evaluate(key, arrivals)
        return cache[key]

    # 初始化种群
    population: List[List[int]] = [list(FIXED_PLAN)]
    population += [random_feasible_plan(rng) for _ in range(POPULATION_SIZE - 1)]

    best = list(FIXED_PLAN)
    best_f = fitness(best)
    convergence_gen = 0
    history = [best_f]

    # 适应度评价
    for gen in range(1, GENERATIONS + 1):
        population.sort(key=fitness)
        if means is not None:
            means.append(sum(map(fitness, population)) / len(population))
        if fitness(population[0]) < best_f:
            best = population[0][:]
            best_f = fitness(best)
            convergence_gen = gen

        # 二元锦标赛选择
        def select() -> List[int]:
            a = population[rng.randint(POPULATION_SIZE)]
            b = population[rng.randint(POPULATION_SIZE)]
            return a if fitness(a) < fitness(b) else b

        # 固定概率交叉 + 变异 + 种群更新
        next_pop: List[List[int]] = []
        while len(next_pop) < POPULATION_SIZE:
            parent_a = select()
            parent_b = select()
            child = parent_a[:]

            if rng.random() < P_CROSS:
                cut = 1 + rng.randint(3)
                child = [parent_a[i] if i < cut else parent_b[i] for i in range(4)]

            if rng.random() < P_MUTATE:
                i, j = rng.randint(4), rng.randint(4)
                delta = 1 + rng.randint(8)
                child[i] += delta
                child[j] -= delta

            if not is_feasible(child):
                child = parent_a[:]

            next_pop.append(child)

        population = next_pop
        history.append(best_f)

    return {
        "plan": tuple(best),
        "F": best_f,
        "convergence": convergence_gen,
        "history": history,
    }


if __name__ == "__main__":
    from model import SCENES, generate_arrivals, simulate

    for name, rates in SCENES.items():
        result = run(generate_arrivals(rates, 42), 42)
        metrics = simulate(result["plan"], generate_arrivals(rates, 42))
        print(f"{name}: 配时={result['plan']}  "
              f"平均等待={metrics['D']:.1f}s  通行量={metrics['V']:.0f}辆/h  "
              f"收敛于第{result['convergence']}代")
