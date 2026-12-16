import React from 'react'
import { Radio, Rocket, Headset } from 'lucide-react'
export function Badge({ icon, size = 24 }) {
  if (icon === 'radio')
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <circle cx="16" cy="16" r="3.3" />
        <path d="M10 22a8.6 8.6 0 1 1 12 0M6.5 26a13.8 13.8 0 1 1 19 0" />
      </svg>
    )
  const Glyph = { radio: Radio, rocket: Rocket, support: Headset }[icon] || Radio
  return <Glyph size={size} strokeWidth={1.8} />
}
export function Teams({ width = 48 }) {
  return (
    <svg width={width} height={width} viewBox="0 0 52 50" aria-hidden="true">
      <circle cx="43" cy="12" r="5.5" fill="#5251de" />
      <rect x="34" y="20" width="17" height="21" rx="6" fill="#5654dd" />
      <circle cx="29" cy="10" r="7.5" fill="#8181ff" />
      <path d="M17 20H39V35a11 11 0 0 1-22 0Z" fill="#7674f4" />
      <rect x="2" y="14" width="26" height="26" rx="3" fill="#4241d6" />
      <path d="M9 21h12m-6 0v13" stroke="white" strokeWidth="3" />
    </svg>
  )
}
export const Now = () => (
  <span aria-label="ServiceNow" className="now">
    now
  </span>
)
