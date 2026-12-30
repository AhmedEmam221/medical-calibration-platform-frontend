/** Decorative line drawings. No device readings are displayed. */
export function Instrument({ name }: { name: string }) {
  const monitor = /monitor|ecg|electrocardio|defib/i.test(name);
  const pump = /pump|infus|syringe/i.test(name);
  const vent = /ventilat|anesthe/i.test(name);
  const lab = /centrifuge|analy[sz]|autoclave|steriliz/i.test(name);
  return (
    <div className="instrument" aria-hidden="true">
      <svg
        viewBox="0 0 360 174"
        fill="none"
        stroke="#bde0d4"
        strokeWidth="1.7"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path
          stroke="var(--sage)"
          strokeWidth="1"
          d="M60 20v134m-6-134h12m-12 134h12M300 20v134m-6-134h12m-12 134h12"
        />
        {monitor ? (
          <>
            <path fill="#304f63" d="M165 122v17l-34 7v6h98v-6l-34-7v-17z" />
            <rect x="90" y="19" width="180" height="106" rx="10" fill="#345569" />
            <rect x="102" y="31" width="139" height="80" rx="4" fill="#22384f" />
            <path stroke="#93d9b6" strokeWidth="2.5" d="M113 65h15l5-8 6 15 8-32 7 44 6-19h20l7-7 6 7h36" />
            <path d="M114 92q7-17 14 0t14 0 14 0 14 0 14 0 14 0 14 0 14 0M252 43h6m-6 11h6m-6 11h6M111 118h18" />
            <circle cx="255" cy="97" r="7" />
          </>
        ) : pump ? (
          <>
            <path d="M151 17v141m0-130h-25v13m25-13h31M124 41h5l8 14v28h-22V55zM126 83v43q0 15 19 15h57q15 0 15-18" />
            <rect x="159" y="31" width="85" height="93" rx="8" fill="#345569" />
            <rect x="168" y="41" width="66" height="30" rx="3" fill="#22384f" />
            <path d="M177 55h26m-26 6h13m-22 21h66m-66 9h66m-66 9h66m-66 13h18M116 67h20" />
            <circle cx="226" cy="112" r="5" />
          </>
        ) : vent ? (
          <>
            <rect x="113" y="15" width="114" height="77" rx="8" fill="#345569" />
            <path d="M123 25h75v55h-75zM130 60h8q3-32 12-9t13 0q3-18 10 0t16 0M135 92v14m70-14v14M109 106h123v24H109zM170 130v19m-41 0h82M232 117c55 0 51-72 15-72h-20" />
            <circle cx="213" cy="69" r="6" />
            <circle cx="131" cy="154" r="5" />
            <circle cx="209" cy="154" r="5" />
          </>
        ) : lab ? (
          <>
            <path fill="#345569" d="M90 76l28-43h125l27 43v57H90z" />
            <path d="M90 76h180m-166 57v7h20v-7m112 0v7h20v-7M105 90h70v29h-70zM114 99h35m-35 10h16" />
            <ellipse cx="180" cy="54" rx="53" ry="14" fill="#22384f" />
            <ellipse cx="180" cy="54" rx="25" ry="7" />
            <circle cx="239" cy="104" r="14" />
          </>
        ) : (
          <>
            <rect x="94" y="47" width="172" height="90" rx="10" fill="#345569" />
            <path d="M145 47V29h70v18M107 61h83v58h-83zM120 104a29 29 0 0 1 57 0m-28 0 15-17M211 111h37m-37 8h37" />
            <circle cx="229" cy="82" r="15" />
          </>
        )}
      </svg>
    </div>
  );
}
