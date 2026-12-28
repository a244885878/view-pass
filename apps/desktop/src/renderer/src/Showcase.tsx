import { useState } from 'react'
import {
  Check,
  CircleAlert,
  CircleCheck,
  Database,
  Inbox,
  Layers,
  LoaderCircle,
  MessageSquarePlus,
  Monitor,
} from 'lucide-react'
import { art } from './illustrations'
import './showcase.css'

const stories = [
  ['一键切换页面状态', '正常、空数据、加载中和加载失败，逐个检查。'],
  ['在画面上标出问题', '框选错位的位置，把截图和场景一起留给开发。'],
  ['修好以后，回到原处看', '对照同一页面的修复前后，确认无误再打钩。'],
] as const

function CourseCards({ count = 3 }: { count?: number }) {
  return (
    <div className="miniTiles">
      {art.slice(1, count + 1).map((src, i) => (
        <div key={i} className="miniTile">
          <img alt="" src={src} />
          <i />
          <i />
        </div>
      ))}
    </div>
  )
}

function CoursePreview() {
  return (
    <div className="miniWindow">
      <div className="miniTop">
        <i />
        <i />
        <i />
        <b>
          <Layers />
          课程目录
        </b>
        <Monitor />
      </div>
      <div className="miniCanvas">
        <div className="scenePicture">
          <img alt="" src={art[0]} />
          <strong>山野水彩插画课</strong>
          <i />
          <i />
        </div>
        <CourseCards />
      </div>
    </div>
  )
}

function PageStates() {
  return (
    <>
      <div className="floatList">
        <b>
          页面场景<span>4</span>
        </b>
        <div className="currentSample">
          <Database />
          有数据
          <Check />
        </div>
        <div>
          <Inbox />
          空数据
        </div>
        <div>
          <LoaderCircle />
          加载中
        </div>
        <div>
          <CircleAlert />
          加载失败
        </div>
      </div>
      <div className="passed">
        <CircleCheck />
        审查通过
      </div>
      <div className="pointer">
        <svg viewBox="0 0 28 28">
          <path
            strokeLinejoin="round"
            stroke="white"
            strokeWidth="1.8"
            fill="#5546e8"
            d="M3 2l22 13-10 1-5 9Z"
          />
        </svg>
      </div>
    </>
  )
}

function Annotation() {
  return (
    <>
      <div className="demoRect">
        <b>1</b>
      </div>
      <div className="demoComment">
        <strong>
          <MessageSquarePlus />
          标注问题
        </strong>
        <p>第一张卡片的标题偏低了。</p>
      </div>
    </>
  )
}

function Comparison() {
  return (
    <div className="pairArt">
      <div>
        <strong>
          <CircleAlert />
          修改前
        </strong>
        <CourseCards count={2} />
      </div>
      <div>
        <strong>
          <CircleCheck />
          修改后
        </strong>
        <CourseCards count={2} />
      </div>
    </div>
  )
}

export function Showcase() {
  const [step, setStep] = useState(0)
  return (
    <aside className="showcase" aria-label="功能预览">
      <div className="story">
        <div className="slides" aria-live="polite">
          {stories.map(([title, description], i) => (
            <div
              className="slide"
              key={title}
              aria-hidden={step !== i}
              data-position={Math.sign(i - step)}
            >
              <div className={'stage story' + i} aria-hidden="true">
                {i !== 2 && <CoursePreview />}
                {i === 0 ? <PageStates /> : i === 1 ? <Annotation /> : <Comparison />}
              </div>
              <div className="pitch">
                <h2>{title}</h2>
                <p>{description}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="pager" role="group" aria-label="功能预览切换">
          {stories.map(([text], i) => (
            <button
              key={text}
              onClick={() => setStep(i)}
              aria-label={text}
              aria-pressed={i === step}
              onKeyDown={(event) => {
                if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
                event.preventDefault()
                const next =
                  (i + (event.key === 'ArrowRight' ? 1 : -1) + stories.length) % stories.length
                setStep(next)
                event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus()
              }}
            >
              <span />
            </button>
          ))}
          <i
            className="indicator"
            aria-hidden="true"
            style={{ transform: 'translateX(' + step * 100 + '%)' }}
          />
        </div>
      </div>
    </aside>
  )
}
