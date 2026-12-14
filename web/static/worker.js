importScripts('https://cdn.jsdelivr.net/pyodide/v0.27.7/full/pyodide.js');
async function start(){
  const py = await loadPyodide();
  py.FS.mkdirTree('/project/web');
  await Promise.all(['model','fixed_timing','standard_ga','improved_ga','web/server'].map(async name=>{
    const response = await fetch('../../'+name+'.py');
    if(!response.ok) throw Error(name+' 加载失败');
    py.FS.writeFile('/project/'+name+'.py',await response.text());
  }));
  py.runPython(`
import sys, json, urllib.parse
sys.path.insert(0, '/project')
from web import server
def dispatch(path):
    url = urllib.parse.urlparse(path)
    query = urllib.parse.parse_qs(url.query)
    routes = {'/api/optimize': server.api_optimize, '/api/compare': server.api_compare,
              '/api/ablation': server.api_ablation, '/api/northboost': server.api_northboost}
    return json.dumps(server.api_meta() if url.path == '/api/meta' else routes[url.path](query))
`);
  return py.globals.get('dispatch');
}
const ready = start();
onmessage = async ({data:{id,path}})=>{
  try { postMessage({id,value:JSON.parse((await ready)(path))}); }
  catch(e){ postMessage({id,error:String(e)}); }
};
