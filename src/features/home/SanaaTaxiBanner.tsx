/**
 * بانر متجهي محلي (SVG) يمثل تاكسي صنعاء الأصفر أمام جبال ومعالم صنعاء القديمة.
 * خالٍ من أي روابط صور خارجية لضمان عمله دون انقطاع في وضع PWA.
 */
export function SanaaTaxiBanner() {
  return (
    <div
      className="relative overflow-hidden rounded-2xl bg-navy-dark"
      aria-label="تاكسي صنعاء"
    >
      <svg
        viewBox="0 0 400 132"
        className="block h-32 w-full"
        role="img"
        aria-label="رسم توضيحي لتاكسي أصفر في شوارع صنعاء"
      >
        <defs>
          <linearGradient id="sanaa-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1E293B" />
            <stop offset="100%" stopColor="#334155" />
          </linearGradient>
          <linearGradient id="sanaa-glow" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FACC15" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#FACC15" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* سماء صنعاء المسائية الهادئة */}
        <rect width="400" height="132" fill="url(#sanaa-sky)" />
        <circle cx="72" cy="36" r="44" fill="url(#sanaa-glow)" />
        <circle cx="72" cy="36" r="14" fill="#FACC15" fillOpacity="0.9" />

        {/* جبل نقم البعيد */}
        <path
          d="M0 96 L58 62 L118 82 L182 54 L250 78 L322 50 L400 84 L400 104 L0 104 Z"
          fill="#0F172A"
          fillOpacity="0.45"
        />

        {/* واجهة مباني صنعاء القديمة وأحزمتها الهندسية البيضاء */}
        <g fill="#293548">
          <rect x="268" y="34" width="38" height="70" rx="2" />
          <rect x="312" y="22" width="44" height="82" rx="2" />
          <rect x="360" y="42" width="32" height="62" rx="2" />
          <rect x="228" y="54" width="34" height="50" rx="2" />
        </g>

        {/* تفاصيل معمارية يمنية (قمريات وخطوط جصية) */}
        <g stroke="#E2E8F0" strokeOpacity="0.55" strokeWidth="1.5" fill="none">
          <line x1="312" y1="44" x2="356" y2="44" strokeDasharray="3 3" />
          <line x1="312" y1="68" x2="356" y2="68" />
          <line x1="268" y1="56" x2="306" y2="56" strokeDasharray="3 3" />
          <line x1="360" y1="60" x2="392" y2="60" />
        </g>
        <g fill="#FACC15" fillOpacity="0.72">
          <rect x="322" y="30" width="6" height="8" rx="3" />
          <rect x="339" y="30" width="6" height="8" rx="3" />
          <rect x="322" y="52" width="6" height="9" rx="1" />
          <rect x="339" y="52" width="6" height="9" rx="1" />
          <rect x="278" y="42" width="5" height="7" rx="2.5" />
          <rect x="291" y="42" width="5" height="7" rx="2.5" />
          <rect x="239" y="64" width="5" height="7" rx="1" />
          <rect x="371" y="49" width="5" height="6" rx="2.5" />
        </g>

        {/* الطريق */}
        <rect x="0" y="98" width="400" height="34" fill="#0F172A" />
        <line
          x1="0"
          y1="115"
          x2="400"
          y2="115"
          stroke="#FACC15"
          strokeOpacity="0.5"
          strokeWidth="2"
          strokeDasharray="16 14"
        />

        {/* ظل السيارة */}
        <ellipse cx="146" cy="105" rx="64" ry="5.5" fill="#020617" fillOpacity="0.55" />

        {/* هيكل تاكسي صنعاء الأصفر */}
        <g transform="translate(86, 56)">
          {/* علامة التاكسي العلوية */}
          <rect x="46" y="0" width="24" height="8" rx="2" fill="#FACC15" />
          <rect x="49" y="2" width="18" height="4" rx="1" fill="#1E293B" />

          {/* السقف والزجاج */}
          <path
            d="M28 24 L40 9 C42 7 45 6 48 6 L78 6 C82 6 85 8 88 11 L98 24 Z"
            fill="#FACC15"
          />
          <path
            d="M36 22 L44 12 C45 10.5 47 10 49 10 L62 10 L62 22 Z"
            fill="#0F172A"
            fillOpacity="0.88"
          />
          <path
            d="M66 10 L78 10 C80 10 82 11 84 12.5 L91 22 L66 22 Z"
            fill="#0F172A"
            fillOpacity="0.88"
          />

          {/* جسم السيارة */}
          <path
            d="M6 34 C6 28 10 24 16 24 L106 24 C114 24 120 28 122 34 L122 42 C122 44 120 46 118 46 L10 46 C8 46 6 44 6 42 Z"
            fill="#FACC15"
          />
          {/* شريط جانبي داكن مميز للتاكسي */}
          <rect x="8" y="33" width="112" height="3.5" fill="#1E293B" fillOpacity="0.82" />
          {/* المصباح الأمامي */}
          <rect x="115" y="28" width="7" height="5" rx="1.5" fill="#FEF9C3" />
          {/* المصباح الخلفي */}
          <rect x="6" y="28" width="4" height="5" rx="1" fill="#DC2626" />

          {/* العجلات */}
          <circle cx="30" cy="45" r="9.5" fill="#0F172A" />
          <circle cx="30" cy="45" r="4.5" fill="#94A3B8" />
          <circle cx="96" cy="45" r="9.5" fill="#0F172A" />
          <circle cx="96" cy="45" r="4.5" fill="#94A3B8" />
        </g>

        {/* نص قصير داخل البانر */}
        <g>
          <text
            x="24"
            y="36"
            fill="#FFFFFF"
            fontSize="13"
            fontWeight="700"
            fontFamily="Cairo, sans-serif"
            textAnchor="end"
            direction="rtl"
          >
            صنعاء · خدمة سريعة
          </text>
          <text
            x="24"
            y="53"
            fill="#CBD5E1"
            fontSize="10"
            fontWeight="500"
            fontFamily="Cairo, sans-serif"
            textAnchor="end"
            direction="rtl"
          >
            تسعيرة شفافة بالريال اليمني
          </text>
        </g>
      </svg>
    </div>
  );
}
