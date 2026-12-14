let serial = 0;
const pending = new Map();
let engine;
function simulateRequest(path){
  if(!engine){
    const note = document.createElement('div');
    note.textContent = '正在加载 Python 仿真环境，首次访问需要下载运行库…';
    note.style.cssText = 'position:fixed;top:12px;left:10%;background:#163457;color:white;padding:12px;z-index:9999';
    document.body.append(note);
    engine = new Worker('./worker.js');
    engine.onmessage = ({data:{id,error,value}})=>{
      note.remove();
      const task = pending.get(id);
      pending.delete(id);
      if(error) task.reject(Error(error)); else task.resolve(value);
    };
    engine.onerror = ()=>{
      note.remove();
      pending.forEach(task=>task.reject(Error('仿真环境加载失败，请检查网络后刷新')));
      pending.clear();
      engine = null;
    };
  }
  return new Promise((resolve,reject)=>{
    const id = ++serial;
    pending.set(id,{resolve,reject});
    engine.postMessage({id,path});
  });
}
