import sys

from model import SCENES, SEEDS, generate_arrivals, simulate
import fixed_timing
import standard_ga
import improved_ga

ALGORITHMS = (
    ("固定配时", fixed_timing),
    ("标准GA", standard_ga),
    ("改进GA", improved_ga),
)
DEMO_SEED = 42
LINE = "=" * 92
SEP = "-" * 92


def print_comparison_table():
    """三种算法的核心指标对比（3 种子平均）。"""
    print(LINE)
    print("智能交通信号灯自适应控制系统 —— 三种配时算法对比")
    print(LINE)
    print(f"{'场景':<10}{'算法':<10}{'平均等待s':>12}{'平均排队':>10}"
          f"{'最大排队':>10}{'通行量辆/h':>12}{'收敛代数':>10}")
    print(SEP)

    for scene, rates in SCENES.items():
        for name, algorithm in ALGORITHMS:
            metrics_list = []
            convergences = []
            for seed in SEEDS:
                arrivals = generate_arrivals(rates, seed)
                if name == "固定配时":
                    result = algorithm.run(arrivals)
                else:
                    result = algorithm.run(arrivals, seed)
                metrics_list.append(simulate(result["plan"], arrivals))
                convergences.append(result.get("convergence", 0))

            n = len(metrics_list)
            avg = lambda key: sum(m[key] for m in metrics_list) / n
            conv = "—" if name == "固定配时" else f"{sum(convergences) / n:.1f}"
            print(f"{scene:<10}{name:<10}{avg('D'):>12.1f}{avg('A'):>10.1f}"
                  f"{avg('Q'):>10.0f}{avg('V'):>12.0f}{conv:>10}")
        print(SEP)


def print_history_table(std_history, imp_history):
    print(f"  {'代数':<8}{'标准GA':>14}{'改进GA':>14}")
    n = max(len(std_history), len(imp_history))
    for gen in range(n):
        s = f"{std_history[gen]:>14.3f}" if gen < len(std_history) else " " * 14
        i = f"{imp_history[gen]:>14.3f}" if gen < len(imp_history) else " " * 14
        print(f"  {gen:<8}{s}{i}")


def print_best(name, history):
    best = min(history)
    gen = history.index(best)          # 初始代为第 0 代
    print(f"  {name} 历史最优：第 {gen} 代，F={best:.3f}")


def show_convergence_plot(plot_data):
    data = [(scene, std, imp) for scene, _rates, std, imp in plot_data]
    import plot_curves
    plot_curves.draw(data)


def print_details(scenes):
    """每个场景的历史最优（单种子）。"""
    print()
    print(LINE)
    print(f"历史最优（单种子 seed={DEMO_SEED}")
    print(LINE)

    plot_data = []
    for scene in scenes:
        rates = SCENES[scene]
        arrivals = generate_arrivals(rates, DEMO_SEED)
        print()
        print(f"【{scene}】车流 北/东/南/西 = "
              f"{rates[0]}/{rates[1]}/{rates[2]}/{rates[3]} 辆/h")

        std = standard_ga.run(arrivals, DEMO_SEED)
        imp = improved_ga.run(arrivals, DEMO_SEED)

        print_history_table(std["history"], imp["history"])

        print("  —— 历史最优 ——")
        print_best("标准GA", std["history"])
        print_best("改进GA", imp["history"])

        plot_data.append((scene, rates, std["history"], imp["history"]))

    return plot_data


def main():
    print_comparison_table()

    requested = [a for a in sys.argv[1:] if a in SCENES]
    scenes = requested or list(SCENES)
    plot_data = print_details(scenes)

    show_convergence_plot(plot_data)


if __name__ == "__main__":
    main()
