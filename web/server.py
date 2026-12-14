"""
可视化界面后端服务
启动： python web/server.py [--port 8000]
浏览器打开： http://127.0.0.1:8000
"""
import argparse
import json
import os
import sys
import urllib.parse
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

# 把算法所在目录（上一级）加入模块搜索路径，直接 import 现有代码
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

import model
import fixed_timing
import standard_ga
import improved_ga

STATIC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
SOURCE_FILES = ("model.py", "fixed_timing.py", "standard_ga.py", "improved_ga.py", "main.py")


def _flow_from_query(query: dict):
    """读取可选的 flow=北,东,南,西；非法则回退到场景默认值。"""
    raw = query.get("flow", [""])[0] if isinstance(query, dict) else ""
    if not raw:
        return None
    try:
        vals = tuple(int(x) for x in raw.split(","))
        if len(vals) == 4 and all(0 <= v <= 2000 for v in vals):
            return vals
    except ValueError:
        pass
    return None


def _scene_rates(query):
    name = query.get("scene", ["早高峰"])[0]
    if name not in model.SCENES:
        name = "早高峰"
    return name, _flow_from_query(query) or model.SCENES[name]


def metrics_of(plan, arrivals):
    m = model.simulate(plan, arrivals)
    return {
        "plan": list(plan),
        "D": round(m["D"], 2), "A": round(m["A"], 2),
        "Q": int(m["Q"]), "V": round(m["V"], 0),
        "F": round(m["F"], 3),
    }


def api_meta():
    return {
        "directions": list(model.DIRECTIONS),
        "scenes": {name: list(rates) for name, rates in model.SCENES.items()},
        "cycle": model.CYCLE, "g_min": model.G_MIN, "g_max": model.G_MAX,
        "total_green": model.TOTAL_GREEN, "phase_loss": model.PHASE_LOSS,
        "seeds": list(model.SEEDS),
        "algorithms": [
            {"key": "fixed", "name": "固定配时", "file": "fixed_timing.py"},
            {"key": "standard", "name": "标准GA", "file": "standard_ga.py"},
            {"key": "improved", "name": "改进GA", "file": "improved_ga.py"},
        ],
        "files": list(SOURCE_FILES),
    }


def api_source(name):
    if name not in SOURCE_FILES:
        return {"error": "未知文件"}
    path = os.path.join(ROOT, name)
    with open(path, "r", encoding="utf-8") as f:
        lines = f.read().splitlines()
    return {"file": name, "lines": lines, "count": len(lines)}


def api_optimize(query):
    scene, rates = _scene_rates(query)
    algo = query.get("algo", ["improved"])[0]
    seed = int(query.get("seed", [42])[0])
    arrivals = model.generate_arrivals(rates, seed)

    means = [] if "evolution" in query else None
    trace = [] if "evolution" in query else None
    if algo == "fixed":
        result = fixed_timing.run(arrivals)
    elif algo == "standard":
        result = standard_ga.run(arrivals, seed, means=means)
    else:
        kw = {}
        for flag in ("cross", "mut", "elite", "repair"):
            if flag in query:
                kw[{
                    "cross": "adaptive_crossover", "mut": "adaptive_mutation",
                    "elite": "elitism", "repair": "repair",
                }[flag]] = query[flag][0] not in ("0", "false", "False")
        result = improved_ga.run(arrivals, seed, trace=trace, **kw)

    metrics = metrics_of(result["plan"], arrivals)
    if "evolution" in query:
        enhanced = result if trace else improved_ga.run(arrivals, seed, trace=trace)
        baseline = result if algo == "standard" else standard_ga.run(arrivals, seed, means=means)
        metrics["evolution"] = dict(trace=trace, standardMeans=means, standard=baseline["history"],
                                    improved=enhanced["history"])
    metrics["scene"] = scene
    metrics["algo"] = algo
    metrics["F"] = round(result.get("F", metrics["F"]), 3)
    metrics["convergence"] = result.get("convergence", 0)
    metrics["history"] = [round(x, 3) for x in result.get("history", [])]

    # 100 秒周期内每一秒的 (相位, 灯色)，供路口动画使用
    plan = result["plan"]
    schedule = [[int(p), int(light)] for p, light in
                (model.signal_state(plan, t) for t in range(model.CYCLE))]
    # 每秒四方向到达车辆数（动画里显示排队来源）
    per_second = [[len(row[i]) for i in range(4)] for row in arrivals]
    metrics["schedule"] = schedule
    metrics["per_second"] = per_second
    return metrics


def api_compare(query):
    """3 场景 × 3 算法 × 3 种子；当前场景用当前流量，种子从当前值起连续三个。"""
    current_scene, current_rates = _scene_rates(query)
    base_seed = int(query.get("seed", [42])[0])
    seeds = tuple(base_seed + i for i in range(3))
    rows = []
    algos = [("固定配时", fixed_timing, "fixed"),
             ("标准GA", standard_ga, "standard"),
             ("改进GA", improved_ga, "improved")]
    for scene, default_rates in model.SCENES.items():
        rates = list(current_rates) if scene == current_scene else list(default_rates)
        for name, module, key in algos:
            ds, aa, qq, vv, convs = [], [], [], [], []
            for seed in seeds:
                arrivals = model.generate_arrivals(rates, seed)
                result = (module.run(arrivals) if key == "fixed"
                          else module.run(arrivals, seed))
                m = model.simulate(result["plan"], arrivals)
                ds.append(m["D"]); aa.append(m["A"]); qq.append(m["Q"]); vv.append(m["V"])
                convs.append(result.get("convergence", 0))
            n = len(ds)
            rows.append({
                "scene": scene, "algo": name, "key": key,
                "D": round(sum(ds) / n, 1), "A": round(sum(aa) / n, 1),
                "Q": round(sum(qq) / n), "V": round(sum(vv) / n),
                "conv": "—" if key == "fixed" else round(sum(convs) / n, 1),
            })
    return {"rows": rows, "seeds": list(seeds), "current_scene": current_scene}


def api_ablation(query):
    """改进GA 消融：按当前勾选配置运行一次，返回一行结果（前端逐次累积）。"""
    scene, rates = _scene_rates(query)
    base_seed = int(query.get("seed", [42])[0])
    seeds = tuple(base_seed + i for i in range(3))

    items = [
        ("cross", "自适应交叉", "adaptive_crossover", 68, 73),
        ("mut", "自适应变异", "adaptive_mutation", 75, 79),
        ("elite", "精英保留", "elitism", 81, 83),
        ("repair", "可行解修复", "repair", 100, 103),
    ]

    def enabled(key):
        val = query.get(key, ["1"])[0]
        return str(val).lower() in ("1", "true", "yes", "on")

    kw = {param: enabled(key) for key, label, param, s, e in items}
    on = [label for key, label, param, s, e in items if kw[param]]
    off = [label for key, label, param, s, e in items if not kw[param]]
    name = "完整改进GA" if not off else ("关闭" + "+".join(off))
    detail = "启用：" + ("·".join(on) if on else "无（相当于标准GA）")

    ds, qs, vs, fs, convs, plans = [], [], [], [], [], []
    for seed in seeds:
        arrivals = model.generate_arrivals(rates, seed)
        result = improved_ga.run(arrivals, seed, **kw)
        m = model.simulate(result["plan"], arrivals)
        ds.append(m["D"]); qs.append(m["Q"]); vs.append(m["V"])
        fs.append(result["F"]); convs.append(result["convergence"])
        plans.append(result["plan"])
    n = len(ds)
    row = {
        "name": name, "detail": detail, "code": [20, 32], "plan": list(plans[0]),
        "D": round(sum(ds) / n, 1), "Q": round(sum(qs) / n),
        "V": round(sum(vs) / n), "F": round(sum(fs) / n, 3), "seed_scores": fs, "seeds": seeds,
        "conv": round(sum(convs) / n, 1),
        "signature": "|".join('1' if kw[p] else '0' for _, _, p, _, _ in items),
    }
    return {"scene": scene, "seeds": list(seeds), "row": row}


def api_northboost(query):
    """基于当前场景/流量/种子，北向流量 +50%，观察最优配时是否自动向北向倾斜。"""
    scene, rates = _scene_rates(query)
    rates = list(rates)
    boosted = list(rates)
    boosted[0] = min(2000, int(boosted[0] * 1.5))
    seed = int(query.get("seed", [42])[0])
    out = []
    for label, rs in (("调整前", rates), ("北向+50%", boosted)):
        arrivals = model.generate_arrivals(rs, seed)
        result = improved_ga.run(arrivals, seed)
        m = model.simulate(result["plan"], arrivals)
        out.append({"label": label, "rates": rs, "plan": list(result["plan"]),
                    "D": round(m["D"], 1), "V": round(m["V"])})
    return {"rows": out}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass  # 保持控制台干净

    def _json(self, data, status=200):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _static(self, rel):
        if not rel or rel.endswith("/"):
            rel = "index.html"
        path = os.path.normpath(os.path.join(STATIC, rel))
        if not path.startswith(STATIC) or not os.path.isfile(path):
            self.send_error(404)
            return
        ext = os.path.splitext(path)[1].lower()
        ctype = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
                 ".js": "application/javascript; charset=utf-8"}.get(ext, "application/octet-stream")
        with open(path, "rb") as f:
            body = f.read()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        query = urllib.parse.parse_qs(parsed.query)
        path = parsed.path
        try:
            if path == "/":
                return self._static("index.html")
            if path in ("/style.css","/layout.css","/app.js","/evolution.js","/search.js","/browser.js"):
                return self._static(path[1:])
            if path.startswith("/static/"):
                return self._static(path[len("/static/"):])
            if path == "/api/meta":
                return self._json(api_meta())
            if path == "/api/source":
                return self._json(api_source(query.get("file", ["model.py"])[0]))
            if path == "/api/optimize":
                return self._json(api_optimize(query))
            if path == "/api/compare":
                return self._json(api_compare(query))
            if path == "/api/ablation":
                return self._json(api_ablation(query))
            if path == "/api/northboost":
                return self._json(api_northboost(query))
            self.send_error(404)
        except Exception as exc:  # 返回可读错误，便于前端提示
            self._json({"error": str(exc)}, status=500)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--open", action="store_true")
    args = parser.parse_args()
    print("=" * 64)
    print("  智能交通信号配时 · 可视化实验室")
    print("  算法目录", ROOT)
    print(f"  打开浏览器访问： http://127.0.0.1:{args.port}")
    print("  按 Ctrl+C 停止服务")
    print("=" * 64)
    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    if args.open:
        import webbrowser
        webbrowser.open(f"http://127.0.0.1:{args.port}/")
    server.serve_forever()


if __name__ == "__main__":
    main()

