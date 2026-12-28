import React, { useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Clock,
  Heart,
  Layers,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { art } from '../src/renderer/src/illustrations'
import './style.css'

const courses = [
  {
    title: '山野水彩插画课',
    teacher: '江澜',
    category: '插画',
    count: 10,
    about:
      '跟着江澜老师，用画笔留住自然的光与影。从清晨的远山到落日的湖面，学会用水和色彩表现空气感。',
  },
  {
    title: '构成之美 · 图形与空间',
    teacher: '林念',
    category: '设计',
    count: 12,
    about: '从一组简单的几何形出发，练习构图、对比与节奏，搭建有呼吸感的画面。',
  },
  {
    title: '给日常加点色彩',
    teacher: '许言',
    category: '插画',
    count: 8,
    about: '画下一颗柑橘、一杯咖啡。用轻巧的笔触记录小事，探索日常里的配色灵感。',
  },
  {
    title: '建筑摄影与光影',
    teacher: '陈屿',
    category: '摄影',
    count: 16,
    about: '沿着街道的光影散步，用镜头观察建筑的比例、层次与肌理。',
  },
]
const categories = ['全部', '设计', '插画', '摄影']
const lessons = ['从自然中采集灵感', '画面的节奏与留白', '色彩关系与光线', '完成第一件作品']
function readRoute() {
  const { pathname, search } = window.location
  const params = new URLSearchParams(search)
  return {
    course: Number(pathname.split('/')[2]) || 0,
    panel: params.get('panel'),
    saved: params.has('saved'),
    category: params.get('category') || '全部',
  }
}

function Panel({
  title,
  aside,
  children,
  close,
}: {
  title: string
  aside?: boolean
  children: ReactNode
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      className={aside ? 'drawer' : ''}
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="panelContent">
        <div className="sectionHeading">
          <h2>{title}</h2>
          <button className="icon" aria-label="关闭" onClick={close}>
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

function Academy() {
  const [route, setRoute] = useState(readRoute)
  const [favorites, save] = useState<number[]>([])
  const [search, filter] = useState('')
  const [length, setLength] = useState('不限')
  const [category, pick] = useState(route.category)
  const [answer, setAnswer] = useState('插画')
  const [bookings, book] = useState<number[]>([])
  const current = courses[route.course - 1]
  const booked = bookings.includes(route.course)
  const heading = current?.title ?? (route.saved ? '我的学习' : '课程目录')
  useEffect(() => {
    document.title = heading + ' · 森屿学社'
  }, [heading])
  useEffect(() => {
    function back() {
      const next = readRoute()
      setRoute(next)
      pick(next.category)
    }
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])
  function go(path: string) {
    history.pushState(null, '', path)
    const next = readRoute()
    setRoute(next)
    pick(next.category)
    filter('')
    setLength('不限')
    window.scrollTo(0, 0)
  }
  function panel(name?: string) {
    const url = new URL(location.href)
    if (name) url.searchParams.set('panel', name)
    else url.searchParams.delete('panel')
    history.replaceState(null, '', url)
    setRoute(readRoute())
  }
  function toggle(n: number) {
    save(favorites.includes(n) ? favorites.filter((i) => i !== n) : [...favorites, n])
  }
  const visible = courses
    .map((course, i) => ({ ...course, n: i + 1 }))
    .filter(
      (c) =>
        (route.saved
          ? favorites.includes(c.n) || bookings.includes(c.n)
          : c.n > 1 || !!search || category !== '全部' || length !== '不限') &&
        (category === '全部' || category === c.category) &&
        (c.title + c.teacher).includes(search.trim()) &&
        (length === '不限' || (length === '10 课以内' ? c.count <= 10 : c.count > 10)),
    )
  return (
    <>
      <header>
        <div className="content">
          <button className="identity" onClick={() => go('/courses')}>
            <Layers size={25} />
            森屿学社
          </button>
          <nav>
            <button aria-current={!route.saved} onClick={() => go('/courses')}>
              发现课程
            </button>
            <button aria-current={route.saved} onClick={() => go('/courses?saved=1')}>
              我的学习
            </button>
          </nav>
          <span className="avatar">林</span>
        </div>
      </header>
      <main className="content">
        {current ? (
          <article>
            <button className="back" onClick={() => go('/courses')}>
              <ArrowLeft size={16} />
              全部课程
            </button>
            <div className="detail">
              <img className="poster" src={art[route.course - 1]} alt="" />
              <div className="summary">
                <span className="tag">{current.category}</span>
                <h1>{current.title}</h1>
                <p>{current.about}</p>
                <div className="teacher">
                  {current.teacher} 老师 · 共 {current.count} 课
                </div>
                <div className="actions">
                  <button className="primary" onClick={() => panel(booked ? 'cancel' : 'book')}>
                    {booked ? '取消预约' : '预约试听'}
                    <ArrowRight size={16} />
                  </button>
                  <button className="line" onClick={() => toggle(route.course)}>
                    <Heart
                      size={16}
                      fill={favorites.includes(route.course) ? 'currentColor' : 'none'}
                    />
                    {favorites.includes(route.course) ? '已收藏' : '收藏'}
                  </button>
                </div>
              </div>
            </div>
            <h2>课程大纲</h2>
            {lessons.map((lesson, i) => (
              <div className="lesson" key={lesson}>
                <span>0{i + 1}</span>
                {lesson}
                <small>
                  <Clock size={14} />
                  {12 + i * 6} 分钟
                </small>
              </div>
            ))}
          </article>
        ) : (
          <>
            {!route.saved && (
              <section className="hero" style={{ backgroundImage: 'url("' + art[0] + '")' }}>
                <div>— 本周精选</div>
                <h1>山野水彩插画课</h1>
                <p>跟着江澜老师，用画笔留住自然的光与影。</p>
                <button className="primary" onClick={() => go('/courses/1')}>
                  查看课程
                  <ArrowRight size={15} />
                </button>
              </section>
            )}
            <div className="sectionHeading">
              <h2>{route.saved ? '我的学习' : '探索课程'}</h2>
              <label className="search">
                <Search size={15} />
                <input
                  placeholder="搜索课程"
                  aria-label="搜索课程"
                  value={search}
                  onChange={(e) => filter(e.target.value)}
                />
              </label>
              <button className="line" onClick={() => panel('filter')}>
                <SlidersHorizontal size={15} />
                筛选
              </button>
            </div>
            <div className="topics">
              {categories.map((c) => (
                <button key={c} aria-pressed={category === c} onClick={() => pick(c)}>
                  {c}
                </button>
              ))}
              <button className="help" onClick={() => panel('guide')}>
                帮我选课
                <ChevronRight size={14} />
              </button>
            </div>
            <section className="cards">
              {visible.map((c) => (
                <div className="card" key={c.n}>
                  <button className="link" onClick={() => go('/courses/' + c.n)}>
                    <img src={art[c.n - 1]} alt="" />
                    <strong>{c.title}</strong>
                    <span>
                      {c.teacher} · {c.count} 课{bookings.includes(c.n) ? ' · 已预约' : ''}
                    </span>
                  </button>
                  <button
                    className="favorite"
                    aria-label={'收藏' + c.title}
                    aria-pressed={favorites.includes(c.n)}
                    onClick={() => toggle(c.n)}
                  >
                    <Heart size={16} fill={favorites.includes(c.n) ? 'currentColor' : 'none'} />
                  </button>
                </div>
              ))}
            </section>
            {!visible.length && (
              <div className="zero">
                <p>
                  {route.saved && !favorites.length && !bookings.length
                    ? '收藏或预约课程后，可以在这里找到它们。'
                    : '没有找到符合条件的课程'}
                </p>
                <button className="line" onClick={() => go('/courses')}>
                  查看全部课程
                </button>
              </div>
            )}
          </>
        )}
      </main>
      {route.panel === 'filter' && (
        <Panel title="筛选课程" aside close={() => panel()}>
          <fieldset>
            <legend>课程分类</legend>
            {categories.map((c) => (
              <label key={c}>
                <input
                  type="radio"
                  name="category"
                  checked={category === c}
                  onChange={() => pick(c)}
                />
                {c}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>课程长度</legend>
            {['不限', '10 课以内', '10 课以上'].map((c) => (
              <label key={c}>
                <input
                  type="radio"
                  name="length"
                  checked={length === c}
                  onChange={() => setLength(c)}
                />
                {c}
              </label>
            ))}
          </fieldset>
          <div className="actions">
            <button
              className="line"
              onClick={() => {
                pick('全部')
                setLength('不限')
              }}
            >
              重置
            </button>
            <button className="primary" onClick={() => panel()}>
              查看结果
            </button>
          </div>
        </Panel>
      )}
      {route.panel === 'guide' && (
        <Panel title="帮我选课" aside close={() => panel()}>
          <fieldset>
            <legend>你希望先学什么？</legend>
            {['用画笔记录日常', '探索版面与构图', '用相机捕捉光影'].map((s, i) => {
              const which = ['插画', '设计', '摄影'][i]!
              return (
                <label key={s}>
                  <input
                    type="radio"
                    name="topic"
                    checked={answer === which}
                    onChange={() => setAnswer(which)}
                  />
                  {s}
                </label>
              )
            })}
          </fieldset>
          <button
            className="primary"
            onClick={() => {
              pick(answer)
              setLength('不限')
              filter('')
              panel()
            }}
          >
            查看推荐
            <ArrowRight size={16} />
          </button>
        </Panel>
      )}
      {route.panel === 'book' && current && (
        <Panel title="预约试听课" close={() => panel()}>
          <p>
            {current.title} · {current.teacher} 老师
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              book([...bookings, route.course])
              panel('success')
            }}
          >
            <label>
              主题
              <select>
                {lessons.map((text) => (
                  <option key={text}>{text}</option>
                ))}
              </select>
            </label>
            <label>
              备注（选填）
              <textarea rows={2} maxLength={1000} placeholder="想和老师交流的内容" />
            </label>
            <fieldset>
              <legend>上课方式</legend>
              {['线上', '线下'].map((text, i) => (
                <label key={text}>
                  <input type="radio" name="mode" defaultChecked={!i} />
                  {text}
                </label>
              ))}
            </fieldset>
            <label>
              通知邮箱
              <input type="email" required defaultValue="learner@example.invalid" />
            </label>
            <div className="actions">
              <button type="button" className="line" onClick={() => panel()}>
                取消
              </button>
              <button type="submit" className="primary">
                提交预约
              </button>
            </div>
          </form>
        </Panel>
      )}
      {route.panel === 'success' && (
        <Panel title="预约成功" close={() => panel()}>
          <p>已记录本次体验预约，不会发送真实邮件。</p>
          <button className="primary" onClick={() => panel()}>
            <Check size={16} />
            知道了
          </button>
        </Panel>
      )}
      {route.panel === 'cancel' && (
        <Panel title="确认取消预约？" close={() => panel()}>
          <p>取消后可以重新选择试听课程。</p>
          <div className="actions">
            <button className="line" onClick={() => panel()}>
              保留预约
            </button>
            <button
              className="primary"
              onClick={() => {
                book(bookings.filter((n) => n !== route.course))
                panel()
              }}
            >
              确认取消
            </button>
          </div>
        </Panel>
      )}
    </>
  )
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Academy />
  </React.StrictMode>,
)
