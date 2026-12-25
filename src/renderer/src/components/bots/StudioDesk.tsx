import { DressedBotMascotTile } from './BotMascotBitmapTile'
import { wornBotOutfit } from '../../../../shared/bots/bot-avatar-outfit'
import { mascot, poses, type Actor, type Pose } from './studio-data'

export function StudioAvatar({ actor, small = false }: { actor: Actor; small?: boolean }) {
  return (
    <DressedBotMascotTile
      id={mascot(actor)}
      color={actor.avatarColor}
      outfit={wornBotOutfit(actor.avatarOutfit)}
      size={small ? 'small' : 'large'}
      className={small ? 'size-9 rounded-lg' : 'studio-face'}
    />
  )
}
function Prop({ pose }: { pose: Pose }) {
  if (pose === 'review' || pose === 'ready') {
    return (
      <g className="studio-paper">
        <rect x="74" y="84" width="57" height="27" rx="3" fill="var(--background)" />
        <path d="M80 91h28m-28 6h17m-17 6h26" opacity=".55" />
        <g className="studio-glass">
          <circle cx="122" cy="90" r="9" fill="var(--background)" />
          <path d="m129 97 8 9" strokeWidth="4" />
          <path d="m118 90 3 3 5-6" stroke="var(--status-success)" />
        </g>
      </g>
    )
  }
  if (pose === 'waiting' || pose === 'paused') {
    return (
      <g className="studio-hour">
        <path
          d="M90 84h20m-20 25h20M92 84q0 10 8 12-8 4-8 13h16q0-9-8-13 8-2 8-12Z"
          fill="var(--background)"
        />
        <path d="m96 88 4 5 4-5Zm0 17 4-4 4 4Z" fill="var(--status-warning)" stroke="none" />
      </g>
    )
  }
  if (pose === 'done') {
    return (
      <g>
        <rect x="77" y="90" width="47" height="19" rx="5" fill="var(--background)" />
        <path d="m94 98 5 5 9-9" stroke="var(--status-success)" strokeWidth="3" />
      </g>
    )
  }
  return (
    <g>
      <path d="M69 92h62l6 15q1 3-3 3H66q-4 0-3-3Z" fill="var(--background)" />
      <path d="M73 97h54m-56 5h58" strokeDasharray="3 4" opacity=".6" strokeWidth="2.5" />
      <path d="M89 106h22" strokeWidth="2.5" />
      {(pose === 'typing' || pose === 'fixing' || pose === 'talk') && (
        <g fill="var(--studio-tint)">
          <ellipse cx="83" cy="92" rx="10" ry="6" className="studio-left" />
          <ellipse cx="117" cy="92" rx="10" ry="6" className="studio-right" />
        </g>
      )}
    </g>
  )
}
export function StudioDesk({ actor, pose, slot }: { actor: Actor; pose: Pose; slot: number }) {
  const busy = pose === 'typing' || pose === 'fixing'
  const symbol =
    pose === 'idle'
      ? 'z Z'
      : pose === 'error'
        ? '!'
        : pose === 'fixing'
          ? '↻'
          : pose === 'thinking' || pose === 'talk'
            ? '•••'
            : pose === 'ready'
              ? '?'
              : ''
  return (
    <span
      className="studio-desk"
      data-pose={pose}
      style={{ animationDelay: `${-(slot % 5) * 0.32}s` }}
      aria-label={poses[pose]}
    >
      <span className="studio-seat" />
      <span className="studio-head">
        <StudioAvatar actor={actor} />
      </span>
      {symbol && <span className="studio-thought">{symbol}</span>}
      <svg
        aria-hidden="true"
        width="200"
        height="138"
        viewBox="0 0 200 138"
        className="absolute inset-0"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <ellipse cx="100" cy="126" rx="84" ry="6" fill="currentColor" opacity=".08" stroke="none" />
        <path d="M28 112v14h8l3-14m122 0 3 14h8v-14" fill="var(--muted)" />
        <path d="M15 109h170v5q0 3-4 3H19q-4 0-4-3Z" fill="var(--studio-tint)" />
        <path d="M15 109l12-20h146l12 20Z" fill="var(--background)" />
        {slot % 2 === 0 ? (
          <g>
            <path
              d="M46 86q0-11-12-13 0 12 12 13Zm1 0q-1-15 10-14 0 11-10 14Z"
              fill="var(--status-success)"
            />
            <path d="M37 86h19l-3 14H40Z" fill="var(--muted)" />
          </g>
        ) : (
          <g>
            <path d="M28 97h28v6H28ZM32 91h26v6H32ZM30 85h25v6H30Z" fill="var(--studio-tint)" />
            <path d="M36 88h12m-9 12h13" />
          </g>
        )}
        <Prop pose={pose} />
        {busy ? (
          <g className="studio-screen">
            <rect x="135" y="67" width="45" height="29" rx="4" fill="var(--foreground)" />
            <path d="M157 96v5m-11 1h22" />
            <path
              d="M142 74h20m-15 5h21m-26 5h27m-25 5h14"
              stroke="var(--background)"
              className="studio-code"
            />
          </g>
        ) : (
          <g>
            <path d="M161 88q11-1 7 6-2 3-7 3" fill="var(--background)" />
            <path d="M144 86h17v11q0 5-6 5h-5q-6 0-6-5Z" fill="var(--studio-tint)" />
            <path className="studio-steam" d="M149 81q-4-4 0-8m7 8q-4-4 0-8" opacity=".48" />
          </g>
        )}
      </svg>
    </span>
  )
}
