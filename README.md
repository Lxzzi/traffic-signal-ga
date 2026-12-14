# 交叉口交通信号配时优化

通过车流仿真比较固定配时、标准遗传算法和改进遗传算法。交互页面可查看路口运行、搜索过程和种群进化。

[在线体验](https://lxzzi.github.io/traffic-signal-ga/) · 在线版通过 jsDelivr 加载 Pyodide，在浏览器后台运行 Python 算法。首次加载需要联网。

## 本地启动

推荐 Python 3.12。在项目根目录运行以下命令，仅需 Python 标准库。

```bash
python web/server.py --port 8016 --open
```

Windows 也可双击 start_viz.bat。浏览器访问 http://127.0.0.1:8016/ ，按 Ctrl+C 停止服务。本地版使用 Python 服务，请通过上述网址访问。

## 命令行实验

在有图形界面的环境中安装绘图依赖，再运行对比实验。

```bash
python -m pip install -r requirements.txt
python main.py
```

model.py 定义仿真模型，fixed_timing.py、standard_ga.py 和 improved_ga.py 实现三种配时方法，plot_curves.py 绘制收敛曲线。

## 运行预览

![路口仿真](docs/路口仿真预览.png)
![搜索过程](docs/搜索预览.png)
![种群进化](docs/进化预览.png)
![收敛对比](docs/收敛对比.png)

