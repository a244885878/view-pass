// 登录交互演示。此页没有凭据输入、OAuth 回调或令牌存储。
const entry=$('#login'), sessionView=$('#session'), loginForm=$('#loginForm')
let sessionState='idle', attempt=0, timeoutId
const activeSession=()=>sessionState==='ready'

function previewStory(step){
  // 登录前只展示内置插画与虚构小样，未使用工作台或项目记录。
  const scenes=[
    ['一键切换页面状态','正常、空数据、加载中和加载失败，逐个检查。'],
    ['在画面上标出问题','框选错位的位置，把截图和场景一起留给开发。'],
    ['修好以后，回到原处看','对照同一页面的修复前后，确认无误再打钩。']
  ]
  const tile=i=>`<div class="miniTile"><img alt="" src="${art[i]}"><i></i><i></i></div>`
  const artboard=`<div class="miniWindow">
    <div class="miniTop"><i></i><i></i><i></i><b>${ico('Layers',15)}课程目录</b>${ico('Monitor',16)}</div>
    <div class="miniCanvas">
      <div class="scenePicture"><img alt="" src="${art[0]}"><strong>山野水彩插画课</strong><i></i><i></i></div>
      <div class="miniTiles">${[1,2,3].map(tile).join('')}</div>
    </div></div>`
  const layers=[
    `<div class="floatList"><b>页面场景<span>4</span></b>
    ${[['Database','有数据'],['Inbox','空数据'],['LoaderCircle','加载中'],['CircleAlert','加载失败']].map(([ic,n],i)=>`<div class="${!i?'currentSample':''}">${ico(ic)}${n}${!i?ico('Check'):''}</div>`).join('')}</div>
    <div class="passed">${ico('CircleCheck',18)} 审查通过</div><div class="pointer"><svg viewBox="0 0 28 28"><path stroke-linejoin="round" stroke="white" stroke-width="1.8" fill="#5546e8" d="M3 2l22 13-10 1-5 9Z"/></svg></div>`,
    `<div class="demoRect"><b>1</b></div>
    <div class="demoComment"><strong>${ico('MessageSquarePlus')} 标注问题</strong><p>第一张卡片的标题偏低了。</p></div>`,
    `<div class="pairArt">${['修改前','修改后'].map((v,i)=>`<div><strong>${ico(i?'CircleCheck':'CircleAlert')}${v}</strong><div class="miniTiles">${tile(1)+tile(2)}</div></div>`).join('')}</div>`
  ]
  $('#featureArt').className='stage story'+step
  $('#featureArt').innerHTML=(step===2?'':artboard)+layers[step]
  $('.pitch').innerHTML=`<h2>${scenes[step][0]}</h2><p>${scenes[step][1]}</p>`
  $('.pager').innerHTML=scenes.map(([title],i)=>`<button data-story="${i}" aria-label="${title}" aria-pressed="${i===step}"><span></span></button>`).join('')
}

function showLogin(state='idle',message='',focus=false){
  clearTimeout(timeoutId)
  const id=++attempt
  sessionState=state
  if(state==='waiting'){
    loginForm.innerHTML=`<div class="pendingIcon">${ico('LoaderCircle',22)}</div><h1>等待 ChatGPT 授权</h1>
      <p class="lead">正式版会在系统浏览器中完成登录。这里可以模拟授权结果，体验返回工作台的过程。</p>
      <button class="authorizeDemo" data-auth="accept" data-attempt="${id}">模拟授权并进入工作台 ${ico('ArrowRight',18)}</button>
      <div class="pendingActions"><button data-auth="cancel">取消登录</button><button data-auth="fail">模拟授权失败</button></div>`
    timeoutId=setTimeout(()=>{if(attempt===id&&sessionState==='waiting')showLogin('failed','登录已超时，请重新发起授权。',true)},120000)
  }else{
    loginForm.innerHTML=`<h1>登录 ViewPass</h1>
      <p class="lead">使用 ChatGPT 账号进入前端审查工作台。</p>
      ${message?`<div class="authMessage ${state}" role="status">${ico(state==='failed'?'CircleAlert':'Info',16)}${message}</div>`:''}
      <button class="signIn" data-auth="start">Continue with ChatGPT ${ico('ArrowUpRight',18)}</button>
      <p class="entryNote">${ico('ShieldCheck',17)}<span>项目和审查记录保存在本机。登录不会上传代码或截图。</span></p>
      <details class="authDetail"><summary>登录会消耗 ChatGPT 额度吗？ ${ico('ChevronDown',15)}</summary>
      <p>仅验证身份不会发起 AI 分析。使用套餐前会请你授权，发送材料前也会单独确认。额度不足时，登录状态有效即可继续人工审查。</p></details>`
  }
  if(focus)loginForm.querySelector('button').focus({preventScroll:true})
}

function enterStudio(id){
  if(sessionState!=='waiting'||Number(id)!==attempt)return
  sessionState='ready'
  clearTimeout(timeoutId)
  entry.hidden=true
  sessionView.hidden=false;sessionView.inert=false
  document.title='ViewPass · 前端审查工作台｜交互原型'
  render()
  const head=$('#toolbar h1')
  head.tabIndex=-1;head.focus({preventScroll:true})
}
function planDialog(){
  modal('授权使用 ChatGPT 套餐',`<p>模拟授权后可以从工作台主动发起分析。正式请求会使用你的套餐额度，请先检查积分与自动购买设置。</p>${note('登录不等于授权使用套餐。取消后可继续人工审查。')}`,btn('connect','取消','','border')+primary('approvePlan','模拟授权'))
}
function askLogout(){
  modal('退出 ViewPass？',`<p>退出会关闭当前工作台和 MCP 连接。重新登录演示账号后可继续本轮审查。刷新原型会重置示例记录。</p>`,cancel()+primary('signout','确认退出'))
}
function leaveStudio(){
  close()
  planEnabled=false;mcp=false;task=null;focusedIssue=null;lastPass=null;chosen='inspect'
  clearTimeout(toastTimer)
  $('#toast').classList.remove('show')
  document.body.classList.remove('wide','left','right')
  sessionView.inert=true;sessionView.hidden=true
  for(const id of ['header','nav','toolbar','preview','cover','caption','bottom','inspector','popup','toast'])$('#'+id).replaceChildren()
  entry.hidden=false
  document.title='ViewPass · 登录｜交互原型'
  showLogin('idle','已退出登录。重新登录后可以继续审查。',true)
}
entry.addEventListener('click',e=>{
  const button=e.target.closest('button')
  if(!button||activeSession())return
  if(button.hasAttribute('data-story')){
    const step=Number(button.dataset.story)
    previewStory(step)
    $('.pager button[aria-pressed="true"]').focus({preventScroll:true})
    return
  }
  switch(button.dataset.auth){
    case 'start': if(sessionState!=='waiting')showLogin('waiting','',true);break
    case 'cancel': showLogin('idle','已取消登录，可重新尝试。',true);break
    case 'fail': showLogin('failed','未能验证身份，请重新登录。',true);break
    case 'accept': enterStudio(button.dataset.attempt);break
  }
})
document.addEventListener('keydown',e=>{
  if(sessionState==='waiting'&&e.key==='Escape')showLogin('idle','已取消登录，可重新尝试。',true)
})
previewStory(0)
showLogin()
