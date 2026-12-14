"""
方法三：改进遗传算法
=====================================================
在标准 GA 基础上的四点改进：
  1. 自适应交叉概率：两个父代适应度差异越大，交叉概率越高（0.55~0.95）
  2. 自适应变异概率：种群多样性越低（越早熟），变异概率越高（0.18~0.83）
  3. 精英保留：历代最优个体直接进入下一代，不会被破坏
  4. 可行解修复：越界或周期失衡的子代被修复，而不是丢弃
"""

from typing import Dict, Sequence, List

from model import (
    LCG, FIXED_PLAN, is_feasible, random_feasible_plan, repair_plan,
    evaluate, POPULATION_SIZE, GENERATIONS,
)


def run(
    arrivals,
    seed: int,
    adaptive_crossover: bool = True,
    adaptive_mutation: bool = True,
    elitism: bool = True,
    repair: bool = True,
    trace=None,
) -> Dict[str, object]:

    rng = LCG(seed)
    cache: Dict[tuple, float] = {}

    def fitness(individual: Sequence[int]) -> float:
        key = tuple(individual)
        if key not in cache:
            cache[key] = evaluate(key, arrivals)
        return cache[key]

    population: List[List[int]] = [list(FIXED_PLAN)]
    population += [random_feasible_plan(rng) for _ in range(POPULATION_SIZE - 1)]

    best = list(FIXED_PLAN)
    best_f = fitness(best)
    convergence_gen = 0
    history = [best_f]

    for gen in range(1, GENERATIONS + 1):
        population.sort(key=fitness)
        if fitness(population[0]) < best_f:
            best = population[0][:]
            best_f = fitness(best)
            convergence_gen = gen

        # 种群多样性
        diversity = len({tuple(ind) for ind in population}) / POPULATION_SIZE
        f_values = [fitness(ind) for ind in population]
        # 种群差异性
        f_range = max(f_values) - min(f_values) + 1e-12

        # 二元锦标赛选择
        def select() -> List[int]:
            a = population[rng.randint(POPULATION_SIZE)]
            b = population[rng.randint(POPULATION_SIZE)]
            return a if fitness(a) < fitness(b) else b

        # 改进点1：自适应交叉概率
        def crossover_prob(a: Sequence[int], b: Sequence[int]) -> float:
            if not adaptive_crossover:
                return 0.75
            diff = abs(fitness(a) - fitness(b)) / f_range
            return 0.55 + 0.4 * min(1.0, diff)

        # 改进点2：自适应变异概率
        def mutation_prob() -> float:
            if not adaptive_mutation:
                return 0.24
            return 0.18 + 0.65 * (1.0 - diversity)

        next_pop: List[List[int]] = []
        if elitism:                             # 改进点3：精英保留
            next_pop.append(population[0][:])

        if trace is not None:
            events = []
            trace.append(dict(pop=population, scores=f_values, diversity=diversity,
                              pm=mutation_prob(), events=events, best=best))
        while len(next_pop) < POPULATION_SIZE:
            parent_a = select()
            parent_b = select()
            child = parent_a[:]

            pc = crossover_prob(parent_a, parent_b)
            cut = 0
            if rng.random() < pc:
                cut = 1 + rng.randint(3)
                child = [parent_a[i] if i < cut else parent_b[i] for i in range(4)]

            if trace is not None:
                crossed = child[:]
            mutated = rng.random() < mutation_prob()
            if mutated:
                i, j = rng.randint(4), rng.randint(4)
                delta = 1 + rng.randint(8)
                child[i] += delta
                child[j] -= delta

            if trace is not None:
                raw = child[:]
            if repair:                          # 改进点4：可行解修复
                child = repair_plan(child, rng)
            elif not is_feasible(child):
                child = parent_a[:]

            if trace is not None:
                events.append(dict(a=parent_a, b=parent_b, pc=pc, cut=cut,
                                   crossed=crossed, mutated=mutated, raw=raw, child=child))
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
