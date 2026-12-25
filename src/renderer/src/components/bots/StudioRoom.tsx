import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowRight, GitBranch, MessageCircle, Network } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { StudioDesk } from './StudioDesk'
import { StudioMember } from './StudioMember'
import { actors, station, transfers, poses, type Transfer } from './studio-data'
import { seenAt, type Pulse } from './team-graph-data'
import './studio.css'

function Flight({ link }: { link: Transfer }) {
  const ref = useRef<SVGSVGElement>(null)
  const [d, line] = useState('')
  useLayoutEffect(() => {
    const root = ref.current?.parentElement
    if (!root) {
      return
    }
    const desks = Array.from(root.querySelectorAll<HTMLElement>('[data-desk]'))
    const from = desks.find((v) => v.dataset.desk === link.from),
      to = desks.find((v) => v.dataset.desk === link.to)
    if (!from || !to) {
      return
    }
    function draw(a: HTMLElement, b: HTMLElement) {
      const x = a.offsetLeft + a.offsetWidth / 2,
        y = a.offsetTop + 22
      const u = b.offsetLeft + b.offsetWidth / 2,
        v = b.offsetTop + 22
      const sign = Math.sign(u - x)
      const start = x + sign * 40,
        end = u - sign * 40
      if (y === v) {
        line(`M${start} ${y} Q${(x + u) / 2} ${y - 37} ${end} ${v}`)
      } else {
        const bend = sign === 0 ? Math.min(x + 94, a.offsetLeft + a.offsetWidth - 4) : (x + u) / 2
        line(
          `M${sign ? start : x + 40} ${y} C${bend} ${y + 10} ${bend} ${v - 10} ${
            sign ? end : u + 40
          } ${v}`
        )
      }
    }
    const observer = new ResizeObserver(() => draw(from, to))
    observer.observe(root)
    observer.observe(from)
    observer.observe(to)
    draw(from, to)
    return () => observer.disconnect()
  }, [link.from, link.to])
  return (
    <svg
      ref={ref}
      className="pointer-events-none absolute inset-0 z-10 size-full overflow-visible"
      fill="none"
      aria-hidden="true"
    >
      {d && (
        <>
          <path className="studio-route" d={d} />
          <path pathLength={100} className="studio-flight" d={d} />
        </>
      )}
    </svg>
  )
}
export function StudioRoom({
  p,
  host,
  project,
  animate,
  graph
}: {
  p: Pulse
  host: string
  project: string
  animate: boolean
  graph: () => void
}) {
  const [id, focus] = useState('')
  const roster = actors(p)
  const person = roster.find((m) => m.id === id)
  const seats = roster.map((actor) => ({ actor, ...station(p, actor) }))
  const working = seats.filter((v) => v.working).length
  const recent = transfers(p)
  const [slot, cycle] = useState(0)
  const links = recent.filter((e) => e.live || Math.abs((p.capturedAt ?? 0) - e.at) < 20000)
  const link = links.length ? links[slot % links.length] : undefined
  const latest = link ?? recent[0]
  const name = (key: string) => roster.find((m) => m.id === key)?.name ?? '成员'
  useLayoutEffect(() => {
    if (!animate || links.length < 2) {
      return
    }
    const t = setInterval(() => cycle((n) => n + 1), 3400)
    return () => clearInterval(t)
  }, [links.length, animate])
  return (
    <section
      className="studio-room overflow-hidden rounded-xl border"
      data-team-room=""
      data-paused={!animate}
    >
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <div className="mr-auto min-w-0">
          <p className="truncate text-xs text-muted-foreground">
            {host} / {project}
          </p>
          <h2 className="mt-1 truncate font-semibold">{p.group.name}</h2>
        </div>
        <span className="text-xs text-muted-foreground">
          {working} / {roster.length} 工作中
        </span>
        <Button size="xs" variant="outline" onClick={graph}>
          <Network />
          协作拓扑
        </Button>
      </div>
      <div className="studio-floor">
        {seats.map(({ actor, state, caption, working }, i) => (
          <button
            key={actor.id}
            data-desk={actor.id}
            type="button"
            aria-pressed={actor.id === id}
            onClick={() => focus(actor.id === id ? '' : actor.id)}
            title={`${actor.name} · ${caption}`}
            className="studio-station rounded-xl px-2 pb-3 pt-6 text-xs"
          >
            {link?.to === actor.id && <span className="studio-bubble">{link.label}</span>}
            <StudioDesk actor={actor} slot={i} pose={state} />
            <b className="block max-w-full truncate text-sm">{actor.name}</b>
            <span
              className={`inline-flex max-w-full items-center gap-1 ${
                working
                  ? 'text-status-success'
                  : state === 'error'
                    ? 'text-destructive'
                    : state === 'ready'
                      ? 'text-status-warning-text'
                      : 'text-muted-foreground'
              }`}
            >
              <span className="size-1.5 shrink-0 rounded-full bg-current" />
              {poses[state]}
              <span className="min-w-0 truncate text-muted-foreground">· {actor.agent}</span>
            </span>
            <span className="max-w-full truncate text-muted-foreground">{caption}</span>
          </button>
        ))}
        {link && <Flight link={link} />}
      </div>
      {person && (
        <div className="p-3">
          <StudioMember key={person.id} p={p} person={person} close={() => focus('')} />
        </div>
      )}
      <div className="flex items-center gap-2 border-t px-4 py-2 text-xs text-muted-foreground">
        {latest ? (
          <>
            {latest.label.startsWith('交接') ? (
              <GitBranch className="size-4 shrink-0" />
            ) : (
              <MessageCircle className="size-4 shrink-0" />
            )}
            <span>{link ? '近期' : '上次'}</span>
            <span className="min-w-0 truncate">{name(latest.from)}</span>
            <ArrowRight className="size-3 shrink-0" />
            <span className="min-w-0 truncate">{name(latest.to)}</span>
            <span className="shrink-0">{latest.label}</span>
            <time className="ml-auto shrink-0">{seenAt(latest.at)}</time>
          </>
        ) : (
          <span>点击成员查看任务、对话和 Token</span>
        )}
      </div>
    </section>
  )
}
