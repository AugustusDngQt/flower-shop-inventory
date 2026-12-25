export function GoodsCardArtwork({ name, category, group }: { name: string; category: string; group: 'flower' | 'supply' }) {
  const key = `${name} ${category}`.toLowerCase()

  if (key.includes('hướng dương')) {
    return (
      <svg aria-hidden="true" preserveAspectRatio="xMidYMid slice" viewBox="0 0 320 220">
        <rect fill="#FBF2D8" height="220" width="320" />
        <circle cx="262" cy="48" fill="#fff" opacity=".4" r="44" />
        <path d="M132 220Q138 158 140 112M186 220Q180 156 184 94" fill="none" stroke="#6E8458" strokeLinecap="round" strokeWidth="5.5" />
        <path d="M136 168Q96 146 108 128Q132 134 140 158M182 166Q224 142 234 158Q218 182 184 178" fill="#7D9566" />
        <g transform="translate(184 90)">
          <g fill="#EBB434">
            <ellipse rx="9" ry="28" transform="rotate(0)" />
            <ellipse rx="9" ry="28" transform="rotate(30)" />
            <ellipse rx="9" ry="28" transform="rotate(60)" />
            <ellipse rx="9" ry="28" transform="rotate(90)" />
            <ellipse rx="9" ry="28" transform="rotate(120)" />
            <ellipse rx="9" ry="28" transform="rotate(150)" />
          </g>
          <circle fill="#6F4428" r="16" />
          <circle fill="#54321C" r="11" />
        </g>
        <g transform="translate(132 114) scale(.8)">
          <g fill="#F0BE45">
            <ellipse rx="9" ry="26" transform="rotate(15)" />
            <ellipse rx="9" ry="26" transform="rotate(45)" />
            <ellipse rx="9" ry="26" transform="rotate(75)" />
            <ellipse rx="9" ry="26" transform="rotate(105)" />
            <ellipse rx="9" ry="26" transform="rotate(135)" />
            <ellipse rx="9" ry="26" transform="rotate(165)" />
          </g>
          <circle fill="#6F4428" r="15" />
        </g>
      </svg>
    )
  }

  if (key.includes('tulip')) {
    return (
      <svg aria-hidden="true" preserveAspectRatio="xMidYMid slice" viewBox="0 0 320 220">
        <rect fill="#EBF2F4" height="220" width="320" />
        <circle cx="250" cy="44" fill="#fff" opacity=".48" r="40" />
        <path d="M126 220Q130 156 128 110M162 220Q160 144 162 92M198 220Q192 158 194 112" fill="none" stroke="#748D72" strokeLinecap="round" strokeWidth="5" />
        <path d="M126 190Q96 144 110 112Q126 140 130 185M194 188Q226 142 214 112Q196 140 192 185" fill="#89A286" opacity=".88" />
        <g transform="translate(162 84)">
          <path d="M-20 8C-24 -16 -10 -30 0 -32C10 -30 24 -16 20 8C14 18 -14 18 -20 8Z" fill="#FFFDF8" stroke="#E4DDD3" strokeWidth="1.5" />
          <path d="M-8 12C-10 -12 -2 -26 0 -32C2 -26 10 -12 8 12Z" fill="#F5EFE6" />
        </g>
        <g transform="translate(126 106) rotate(-8)">
          <path d="M-16 6C-19 -14 -8 -24 0 -26C8 -24 19 -14 16 6C11 14 -11 14 -16 6Z" fill="#FFFDF8" stroke="#E4DDD3" strokeWidth="1.5" />
        </g>
        <g transform="translate(196 108) rotate(8)">
          <path d="M-16 6C-19 -14 -8 -24 0 -26C8 -24 19 -14 16 6C11 14 -11 14 -16 6Z" fill="#FFFDF8" stroke="#E4DDD3" strokeWidth="1.5" />
        </g>
      </svg>
    )
  }

  if (key.includes('tú cầu')) {
    return (
      <svg aria-hidden="true" preserveAspectRatio="xMidYMid slice" viewBox="0 0 320 220">
        <rect fill="#E6EEF3" height="220" width="320" />
        <path d="M160 220V128" stroke="#6B8366" strokeLinecap="round" strokeWidth="6" />
        <path d="M158 176Q112 146 122 126Q148 134 158 164M162 170Q208 144 202 124Q176 132 162 160" fill="#7D9677" />
        <g transform="translate(160 96)">
          <circle cx="-26" cy="-6" fill="#8DB6CD" r="20" />
          <circle cx="24" cy="-8" fill="#9AC2D8" r="20" />
          <circle cx="0" cy="-24" fill="#A9CEE2" r="21" />
          <circle cx="-18" cy="18" fill="#7FAAC4" r="19" />
          <circle cx="18" cy="16" fill="#8BB7D0" r="19" />
          <circle cx="0" cy="2" fill="#B5D7E9" r="20" />
          <circle cx="-16" cy="-8" fill="#F2F7FA" r="4" />
          <circle cx="12" cy="-14" fill="#F2F7FA" r="4" />
          <circle cx="2" cy="8" fill="#F2F7FA" r="4" />
        </g>
      </svg>
    )
  }

  if (key.includes('cát tường') || key.includes('baby') || key.includes('trắng')) {
    return (
      <svg aria-hidden="true" preserveAspectRatio="xMidYMid slice" viewBox="0 0 320 220">
        <rect fill="#EEF2EC" height="220" width="320" />
        <path d="M136 220Q144 156 146 108M178 220Q174 152 178 90" fill="none" stroke="#799173" strokeLinecap="round" strokeWidth="4" />
        <path d="M144 170Q110 150 118 134Q138 138 146 158M176 160Q208 140 212 126Q190 132 176 152" fill="#8FA788" />
        <g transform="translate(178 88)">
          <circle fill="#FFFDF9" r="24" stroke="#E0DDD3" strokeWidth="1.5" />
          <circle fill="#F4F1E6" r="13" />
          <circle fill="#BFD09E" r="5" />
        </g>
        <g transform="translate(144 108)">
          <circle fill="#FFFDF9" r="20" stroke="#E0DDD3" strokeWidth="1.5" />
          <circle fill="#F4F1E6" r="10" />
          <circle fill="#BFD09E" r="4" />
        </g>
      </svg>
    )
  }

  if (key.includes('hồng đỏ') || key.includes('đỏ')) {
    return (
      <svg aria-hidden="true" preserveAspectRatio="xMidYMid slice" viewBox="0 0 320 220">
        <rect fill="#F4E6E4" height="220" width="320" />
        <circle cx="255" cy="46" fill="#fff" opacity=".32" r="46" />
        <path d="M126 220Q138 158 144 108M174 220Q170 156 178 96M208 220Q196 168 205 126" fill="none" stroke="#64795C" strokeLinecap="round" strokeWidth="5" />
        <path d="M138 170Q100 144 114 126Q138 130 146 156M180 165Q220 140 232 158Q218 180 185 178" fill="#6F8666" opacity=".92" />
        <g transform="translate(178 86)">
          <circle fill="#A63C44" r="34" />
          <circle cx="-4" cy="-5" fill="#8C2B33" r="14" />
          <path d="M-12 -8C-6 -16 8 -14 10 -4" fill="none" stroke="#E2878E" strokeLinecap="round" strokeWidth="2.5" />
        </g>
        <g transform="translate(132 104)">
          <circle fill="#B5454E" r="26" />
          <circle cx="-2" cy="-3" fill="#8C2B33" r="13" />
        </g>
        <g transform="translate(214 118)">
          <circle fill="#9E353D" r="22" />
          <circle cx="0" cy="-2" fill="#7D242C" r="10" />
        </g>
      </svg>
    )
  }

  if (key.includes('giấy') || key.includes('kraft')) {
    return (
      <svg aria-hidden="true" preserveAspectRatio="xMidYMid slice" viewBox="0 0 320 220">
        <rect fill="#F2ECE2" height="220" width="320" />
        <g transform="translate(160 112)">
          <rect fill="#D5BC9B" height="84" rx="8" transform="rotate(-8)" width="112" x="-74" y="-42" />
          <rect fill="#DEC7A8" height="84" rx="8" stroke="#C5AA87" strokeWidth="1.5" transform="rotate(4)" width="116" x="-46" y="-36" />
          <ellipse cx="52" cy="10" fill="#C7AC89" rx="16" ry="38" transform="rotate(4)" />
          <ellipse cx="52" cy="10" fill="#9E825E" rx="7" ry="19" transform="rotate(4)" />
        </g>
      </svg>
    )
  }

  if (group === 'supply') {
    return (
      <svg aria-hidden="true" preserveAspectRatio="xMidYMid slice" viewBox="0 0 320 220">
        <rect fill="#F8EFE6" height="220" width="320" />
        <g transform="translate(160 112)">
          <path d="M-92 34Q-42 6 12 26T96 14" fill="none" stroke="#E6D2B8" strokeLinecap="round" strokeWidth="14" />
          <circle fill="#EFE0CD" r="44" stroke="#D7BEA0" strokeWidth="2" />
          <circle fill="#F6EBDD" r="34" stroke="#DEC7AA" strokeWidth="1.5" />
          <circle fill="#B59B7B" r="14" />
        </g>
      </svg>
    )
  }

  return (
    <svg aria-hidden="true" preserveAspectRatio="xMidYMid slice" viewBox="0 0 320 220">
      <rect fill="#F9ECEB" height="220" width="320" />
      <circle cx="62" cy="48" fill="#fff" opacity=".45" r="42" />
      <path d="M132 220Q142 162 146 112M176 220Q174 156 178 96M206 220Q198 164 205 122" fill="none" stroke="#758D6E" strokeLinecap="round" strokeWidth="4.5" />
      <path d="M142 172Q108 148 118 132Q140 135 148 158M178 162Q212 138 225 152Q212 174 182 174" fill="#86A07E" opacity=".9" />
      <g transform="translate(176 86)">
        <circle fill="#E3A5A6" r="33" />
        <circle cx="-3" cy="-3" fill="#D58B8D" r="20" />
        <circle cx="2" cy="-5" fill="#B96A6D" r="10" />
      </g>
      <g transform="translate(132 106)">
        <circle fill="#EAC0C0" r="25" />
        <circle cx="0" cy="-3" fill="#CF8386" r="13" />
      </g>
      <g transform="translate(212 116)">
        <circle fill="#DF9E9F" r="21" />
        <circle cx="0" cy="-2" fill="#C4777A" r="10" />
      </g>
    </svg>
  )
}
