// 独立的演示网页。交互只影响当前窗口。
const classes = [
  ['构成之美：图形与空间','林念','12','设计'],
  ['给日常加一点色彩','许言','8','插画'],
  ['建筑摄影的光与影','陈屿','16','摄影'],
  ['山野水彩插画课','江澜','10','插画']
]
let course=3, category='全部', query='', favorites=new Set(),draft={},date=15

function catalog(mode){
  const blank=mode==='empty', loading=mode==='load', fail=mode==='error', long=mode==='long'
  return `<div class="hero" data-el="hero">
    <img src="${art[0]}" alt="">
    <div><small><i></i> 本周精选</small><h2>山野水彩插画课</h2>
    <p>跟着江澜老师，用画笔留住自然的光影。</p>
    <button data-do="course:3">查看课程 ${ico("ArrowRight")}</button></div>
  </div>
  <div class="listTitle"><h3>探索课程</h3>
    <label class="courseSearch" data-el="search">${ico("Search")}<input id="webSearch" type="search" placeholder="搜索课程" aria-label="搜索课程" value="${esc(query)}"></label>
    <button class="filter" data-el="filter" data-do="go:filter">${ico("SlidersHorizontal")} 筛选</button>
  </div>
  <div class="topics" data-el="categories">${['全部','设计','插画','摄影'].map(v=>btn('cat:'+v,v,'',category===v?'sel':'')).join('')}${btn('go:quiz','帮我选课','', 'quizlink')}</div>
  ${fail?notice('TriangleAlert','课程暂时加载失败','请稍后重试','retry','重新加载'):blank?notice('Inbox','还没有匹配的课程','换个关键词或清除筛选条件','retry','清除筛选'):loading?`<div class="tiles">${'<div class="shimmer"></div>'.repeat(3)}</div><div class="loading">${btn('retry','放行一次','Play')}</div>`:`<div id="tiles">${tiles(long)}</div>`}`
}
function notice(icon,title,sub,act,label){
 return `<div class="emptyDemo">${ico(icon,34)}<strong>${title}</strong><p>${sub}</p>${act?btn(act,label,'','forest'):''}</div>`
}
function tiles(long){
 const rows=classes.map(([name,teacher,count,topic],i)=>({name,teacher,count,topic,i}))
 .filter(r=>(category==='全部'||category===r.topic)&&r.name.includes(query.trim())&&(query||category!=='全部'||r.i<3))
 return rows.length?`<div class="tiles" data-el="cards">${rows.map(({name,teacher,count,i})=>`
    <div class="courseTile"><button class="open" data-do="course:${i}">
    <img src="${art[(i+1)%4]}" alt="">
    <b>${long?'零基础进阶 · '+name+'，从色彩搭配到独立完成原创作品的系统训练课':name}</b>
    <small>${teacher} <em></em> ${count} 节课</small></button>
    <button data-el="like" class="like ${favorites.has(i)?'liked':''}" data-do="like:${i}" aria-label="收藏${name}" aria-pressed="${favorites.has(i)}">${ico('Heart')}</button></div>`).join('')}</div>`:notice('Inbox','没有找到课程','换个关键词试试','retry','重置')
}
function detail(){
 return `<button class="backM" data-do="go:catalog">${ico('ArrowLeft')} 所有课程</button>
   <div class="feature"><img data-el="cover" src="${art[(course+1)%4]}" alt="课程主图">
   <div><small>设计研习课　/　${classes[course][3]}</small><h2>${classes[course][0]}</h2><p>${classes[course][1]}老师　·　共 ${classes[course][2]} 节课</p>
   ${btn('go:book','预约试听','CalendarDays','forest','data-el="book"')}</div></div>
   <h3>课程介绍</h3><p>从观察和练习开始，学习构图、色彩与光影的表达。每节都有独立练习，适合刚开始创作的同学。</p>
   <h3>课程目录</h3>${['建立视觉笔记','从日常中捕捉灵感','完成第一幅作品'].map((t,i)=>`<div class="lesson">${ico("CirclePlay")} 0${i+1}　${t}<small>1${i+2}:05</small></div>`).join('')}`
}
function calendar(fixed){
 return `<div class="calendar ${fixed?'correct':''}" data-el="date"><strong>2026 年 12 月</strong>
 <div class="month">${['一','二','三','四','五','六','日','',...Array.from({length:31},(_,i)=>i+1)].map((d,i)=>i<8?`<span>${d}</span>`:btn('day:'+d,d,'',d===date?'picked':'')).join('')}</div>
 <div class="calFoot" data-el="confirm">${btn('backPage','取消') + btn('confirmDate','确认日期','','forest')}</div></div>`
}
function radios(name,values,style='option'){
 return values.map(v=>`<label class="${style}"><input name="${name}" type="radio" value="${v}" ${(draft[name]||values[0])===v?'checked':''}>${v}</label>`).join('')
}
function overlay(page,mode,fixed){
 let title,content,submit='go:catalog',label='确认',drawer=['filter','quiz'].includes(page)
 if(page==='filter'){
   title='筛选课程';label='查看课程'
   content=`<b>课程类型</b><div class="choices" data-el="type">${radios('kind',['全部','录播','直播'],'')}</div><b>开课日期</b>${calendar(fixed)}`
 }else if(page==='quiz'){
   title='帮我选课';label='查看推荐';submit='recommend'
   content=`<h3>想学习什么？</h3><p>我们会按你感兴趣的方向推荐课程。</p><div data-el="topic">${radios('topic',['设计','插画','摄影'])}</div>`
 }else if(page==='cancel'){
   title='取消预约';label='确认取消';submit='cancelBook'
   content=`<p data-el="dialog">确定要取消这次试听吗？取消后，原时段可能会被其他同学预约。</p>`
 }else{
   title='预约试听课';label=mode==='slot'?'下一步':'提交预约';submit=mode==='slot'?'at:book1':'reserve'
   content=mode==='slot'?`<p>选择本周上课时间</p><div data-el="slot">${radios('slot',['周四　10:00 – 11:00','周五　14:00 – 15:00','周六　16:00 – 17:00'])}</div>`:
    `<label data-el="subject">课程主题<select name="subject">${classes.map(([v])=>`<option ${v===draft.subject?'selected':''}>${v}</option>`).join('')}</select></label>
    <label data-el="memo">备注（选填）<input name="memo" placeholder="有什么想告诉老师的？" value="${esc(draft.memo||'')}"></label>
    <b>上课方式</b><div class="choices" data-el="method">${radios('method',['在线','到店'],'')}</div>
    <label data-el="email">接收课程通知的邮箱<input type="email" name="email" value="${esc(draft.email??(mode==='invalid'?'member@':'member@example.invalid'))}"></label>
    ${mode==='invalid'?'<small class="bad">请输入有效的邮箱地址</small>':''}`
 }
 return `<div class="webMask ${drawer?'draw':''}"><section class="sheet">
 <h3>${title}${ib('backPage','X','关闭'+title)}</h3><div class="bodyM">${content}</div>
 <div class="footM">${btn(page==='book'?'go:cancel':'backPage',page==='book'?'取消预约':'返回')+btn(submit,label,'','forest','data-el="submit"')}</div></section></div>`
}
function webpage(it,fixed){
 const page=it.page, mode=it.mode, study=page==='study', user=page==='account', isDetail=['detail','book','cancel'].includes(page)
 const content= user?`<h2>个人资料</h2><label data-el="nickname">昵称<input name="nickname" value="${esc(draft.nickname??'小林')}"></label>${btn('saveProfile','保存','','forest')}`:
 study?`<h2>我的学习</h2>${mode==='empty'?notice('BookOpen','还没有预约的课程','去探索一门感兴趣的课程吧','go:catalog','去选课'):detail()}`:
 isDetail?detail():catalog(mode)
 return `<div class="mori"><div class="mhead"><button class="mBrand" data-do="go:catalog">${ico("Layers",24)}森屿学社</button>
 <button data-do="go:catalog" class="${!study&&!user?'navSel':''}">发现课程</button>
 <button data-do="go:study" class="${study?'navSel':''}">我的学习</button>
 <button class="avatar" aria-label="个人资料" data-do="go:account">林</button></div>
 <div class="mBody">${content}</div>
 ${['filter','quiz','book','cancel'].includes(page)?overlay(page,mode,fixed):''}</div>`
}
