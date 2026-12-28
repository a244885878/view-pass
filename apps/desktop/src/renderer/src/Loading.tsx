import { useSyncExternalStore } from 'react'
import { Skeleton } from 'antd'
import './loading.css'

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
function subscribe(listener: () => void) {
  reduced.addEventListener('change', listener)
  return () => reduced.removeEventListener('change', listener)
}
const motionEnabled = () => !reduced.matches
function useMotion() {
  return useSyncExternalStore(subscribe, motionEnabled)
}

export function SessionSkeleton({ signingOut }: { signingOut: boolean }) {
  const active = useMotion()
  return (
    <div className="sessionLoading" role="status" aria-busy="true">
      <Skeleton
        active={active}
        title={{ width: '52%' }}
        styles={{ title: { height: 34 } }}
        paragraph={{ rows: 1, width: '82%' }}
      />
      <Skeleton.Button active={active} block style={{ height: 48, borderRadius: 10 }} />
      <span>{signingOut ? '正在退出登录…' : '正在验证本机会话…'}</span>
    </div>
  )
}

export function AccountSkeleton() {
  const active = useMotion()
  return (
    <div className="accountLoading" aria-hidden="true">
      <Skeleton
        active={active}
        avatar={{ size: 44 }}
        title={{ width: '42%' }}
        paragraph={{ rows: 1, width: '70%' }}
      />
    </div>
  )
}

export function LibrarySkeleton() {
  const active = useMotion()
  return (
    <div
      className="libraryBody libraryLoading"
      role="status"
      aria-label="正在读取本地项目"
      aria-busy="true"
    >
      <div className="projectNav" aria-hidden="true">
        <div className="navHeading">
          <Skeleton.Node active={active} style={{ width: 80, height: 18 }} />
          <Skeleton.Button active={active} size="small" shape="square" />
        </div>
        <Skeleton.Input active={active} block />
        <div className="projectList">
          {['78%', '57%', '66%'].map((width) => (
            <Skeleton
              key={width}
              active={active}
              avatar={{ size: 18, shape: 'square' }}
              title={{ width }}
              paragraph={false}
            />
          ))}
        </div>
      </div>
      <div className="projectView" aria-hidden="true">
        <div className="projectTitle">
          <Skeleton
            active={active}
            title={{ width: '40%' }}
            styles={{ title: { height: 25 } }}
            paragraph={{ rows: 1, width: '72%' }}
          />
          <Skeleton.Button active={active} />
        </div>
        <Skeleton.Node active={active} style={{ width: 92, height: 18 }} />
        <div className="versionList">
          {['52%', '67%', '43%'].map((width) => (
            <div className="versionItem" key={width}>
              <Skeleton
                active={active}
                title={{ width: '32%' }}
                paragraph={{ rows: 2, width: [width, '47%'] }}
              />
              <Skeleton.Button active={active} />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function ModelSkeleton() {
  const active = useMotion()
  return <Skeleton.Input active={active} block size="large" aria-label="正在读取模型列表" />
}

export function SwitchSkeleton() {
  const active = useMotion()
  return (
    <Skeleton.Node
      active={active}
      className="switchLoading"
      style={{ width: 44, height: 22, borderRadius: 11 }}
    />
  )
}

export function CommitSkeleton() {
  const active = useMotion()
  return (
    <div className="commitLoading" role="status" aria-busy="true" aria-label="读取固定提交">
      <Skeleton
        active={active}
        title={{ width: '48%' }}
        paragraph={{ rows: 2, width: ['62%', '35%'] }}
      />
    </div>
  )
}

export function PreviewSkeleton() {
  const active = useMotion()
  return (
    <div className="previewLoading" role="status" aria-label="正在打开预览" aria-busy="true">
      <div className="loadingPage" aria-hidden="true">
        <div className="loadingPageNav">
          <Skeleton.Avatar active={active} size={24} shape="square" />
          <Skeleton.Node active={active} style={{ width: 'min(108px,32cqw)', height: 15 }} />
          <Skeleton.Avatar active={active} size={24} />
        </div>
        <Skeleton.Node active={active} className="loadingBanner" />
        <Skeleton.Node active={active} style={{ width: '26cqw', height: 18 }} />
        <div className="loadingCards">
          {[1, 2, 3].map((key) => (
            <div key={key}>
              <Skeleton.Node active={active} className="loadingCard" />
              <Skeleton
                active={active}
                title={false}
                paragraph={{ rows: 2, width: ['80%', '52%'] }}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
