const query=new URLSearchParams(location.search), m=query.get('m');
if(/^\d+$/.test(m)){
  const r=await fetch('source/'+m+'.txt');
  if(r.ok){
    document.querySelector('#module').textContent=query.get('name')||'Pinned source';
    const code=document.querySelector('#code'),frag=document.createDocumentFragment();
    (await r.text()).split('\n').forEach((line,i)=>{
      const row=document.createElement('span'), n=document.createElement('a');
      row.id='L'+(i+1); n.href='#'+row.id;n.textContent=String(i+1);
      row.append(n,document.createTextNode(line));frag.append(row);
    });
    code.append(frag);
    function highlight(){
      code.querySelector('.selected')?.classList.remove('selected');
      const line=document.getElementById(location.hash.slice(1));
      if(line){line.classList.add('selected');line.scrollIntoView({block:'center'})}
    }
    highlight();window.addEventListener('hashchange',highlight);
  }
}
