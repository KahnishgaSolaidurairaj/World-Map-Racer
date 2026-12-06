/**
 * Decorative racetrack circuits drawn behind the welcome screen.
 * Purely visual — hidden from screen readers.
 */
function TrackBackdrop() {
  return (
    <svg
      className="track-backdrop"
      viewBox="0 0 1200 800"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        {/* Start/finish checkered strip */}
        <pattern
          id="checker"
          width="16"
          height="16"
          patternUnits="userSpaceOnUse"
        >
          <rect width="16" height="16" fill="#f2f5ff" />
          <rect width="8" height="8" fill="#0b0c0e" />
          <rect x="8" y="8" width="8" height="8" fill="#0b0c0e" />
        </pattern>

        {/* Red/white curbing along the main straight */}
        <pattern id="curb" width="28" height="8" patternUnits="userSpaceOnUse">
          <rect width="28" height="8" fill="#f2f5ff" />
          <rect width="14" height="8" fill="#e10600" />
        </pattern>
      </defs>

      {/* --- Main circuit --- */}
      <g className="circuit circuit-main">
        <path
          className="track-asphalt"
          d="M180 520C120 440 140 330 250 300 360 270 430 330 520 300 610 270 640 170 760 170 900 170 980 250 1010 350 1040 450 990 560 880 590 770 620 700 560 600 570 500 580 470 650 360 650 250 650 200 600 180 520Z"
        />
        <path
          className="track-edge"
          d="M180 520C120 440 140 330 250 300 360 270 430 330 520 300 610 270 640 170 760 170 900 170 980 250 1010 350 1040 450 990 560 880 590 770 620 700 560 600 570 500 580 470 650 360 650 250 650 200 600 180 520Z"
        />
        <path
          className="track-center-line"
          d="M180 520C120 440 140 330 250 300 360 270 430 330 520 300 610 270 640 170 760 170 900 170 980 250 1010 350 1040 450 990 560 880 590 770 620 700 560 600 570 500 580 470 650 360 650 250 650 200 600 180 520Z"
        />
        <rect
          className="start-line"
          x="740"
          y="150"
          width="18"
          height="40"
          fill="url(#checker)"
        />
        <rect
          className="curbing"
          x="790"
          y="196"
          width="170"
          height="8"
          fill="url(#curb)"
          transform="rotate(12 790 196)"
        />
      </g>

      {/* --- Secondary oval, far background --- */}
      <g className="circuit circuit-alt">
        <path
          className="track-asphalt"
          d="M120 180C120 110 210 70 330 70 450 70 520 110 520 180 520 250 450 290 330 290 210 290 120 250 120 180Z"
        />
        <path
          className="track-center-line"
          d="M120 180C120 110 210 70 330 70 450 70 520 110 520 180 520 250 450 290 330 290 210 290 120 250 120 180Z"
        />
      </g>

      <g className="circuit circuit-alt">
        <path
          className="track-asphalt"
          d="M700 700C700 640 780 610 880 620 990 630 1090 600 1140 640 1190 680 1150 760 1040 770 930 780 830 770 760 760 700 750 700 730 700 700Z"
        />
        <path
          className="track-center-line"
          d="M700 700C700 640 780 610 880 620 990 630 1090 600 1140 640 1190 680 1150 760 1040 770 930 780 830 770 760 760 700 750 700 730 700 700Z"
        />
      </g>
    </svg>
  )
}

export default TrackBackdrop
