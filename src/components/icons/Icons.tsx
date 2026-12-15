import React from 'react';
import type { IconName } from '../../types/finance';

interface IconProps {
  name:
    | IconName
    | 'eye'
    | 'eye-off'
    | 'chevron-down'
    | 'chevron-left'
    | 'chevron-right'
    | 'search'
    | 'close'
    | 'edit'
    | 'trash'
    | 'check'
    | 'sync'
    | 'cloud-off'
    | 'download'
    | 'upload'
    | 'sun'
    | 'moon'
    | 'alert'
    | 'trend-up'
    | 'trend-down'
    | 'filter'
    | 'star'
    | 'backspace'
    | 'grid-heat'
    | 'sigma'
    | 'mic'
    | 'layers'
    | 'camera'
    | 'users'
    | 'send'
    | 'copy'
    | 'grip'
    | 'chevron-up'
    | 'nfc';
  size?: number;
  className?: string;
  filled?: boolean;
}

// Bespoke Duotone-Soft Fintech SVG Icon Set crafted for Audit Kehidupan.
// Combines crisp 1.9px geometry with subtle translucent inner fills for native app depth.
export const AppIcon: React.FC<IconProps> = ({
  name,
  size = 20,
  className = '',
  filled = false,
}) => {
  const sw = filled ? 2.1 : 1.9;
  const fillSoft = 'currentColor';
  const softOpacity = filled ? 0.28 : 0.16;
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: sw,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
    'aria-hidden': true as const,
  };

  switch (name) {
    case 'summary':
      return (
        <svg {...common} strokeWidth={filled ? 1.9 : 1.7}>
          <rect x="4" y="4" width="6.5" height="6.5" rx="2" fill={filled ? 'currentColor' : 'none'} />
          <rect x="13.5" y="4" width="6.5" height="6.5" rx="2" fill={filled ? 'currentColor' : 'none'} />
          <rect x="4" y="13.5" width="6.5" height="6.5" rx="2" fill={filled ? 'currentColor' : 'none'} />
          <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2" fill={filled ? 'currentColor' : 'none'} />
        </svg>
      );
    case 'wallet-budget':
      return (
        <svg {...common} strokeWidth={filled ? 1.95 : 1.7}>
          <rect
            x="3.5"
            y="6"
            width="17"
            height="12.5"
            rx="3.2"
            fill={filled ? 'currentColor' : 'none'}
            fillOpacity={filled ? 0.16 : 0}
          />
          <path d="M16 12.25h.01" strokeWidth={2.6} />
        </svg>
      );
    case 'calendar':
      return (
        <svg {...common} strokeWidth={filled ? 1.95 : 1.7}>
          <rect
            x="3.5"
            y="5"
            width="17"
            height="15.5"
            rx="3.2"
            fill={filled ? 'currentColor' : 'none'}
            fillOpacity={filled ? 0.16 : 0}
          />
          <path d="M3.5 10h17" />
          <path d="M8 3.2v3M16 3.2v3" />
        </svg>
      );
    case 'history':
      return (
        <svg {...common} strokeWidth={filled ? 1.95 : 1.7}>
          <path d="M4 12a8 8 0 1 0 2.3-5.6L4 8.7" />
          <path d="M4 4.8v3.9h3.9" />
          <path d="M12 8.2V12l2.6 1.5" />
        </svg>
      );
    case 'settings':
      return (
        <svg {...common} strokeWidth={1.75}>
          <path d="M4 7.5h9M17.5 7.5H20M4 16.5h4.5M13 16.5h7" />
          <circle cx="15.2" cy="7.5" r="2.2" />
          <circle cx="10.7" cy="16.5" r="2.2" />
        </svg>
      );
    case 'plus':
      return (
        <svg {...common}>
          <path d="M12 5.5v13M5.5 12h13" strokeWidth={2.15} />
        </svg>
      );
    case 'food':
      return (
        <svg {...common}>
          <path d="M6.5 3.5v6.5a2.8 2.8 0 0 0 5.6 0V3.5" />
          <path d="M9.3 3.5v17" />
          <path d="M16.8 3.5v17" />
          <path d="M16.8 3.5c2.2 1.1 3.2 3.4 3.2 6.4v2.6h-3.2V3.5Z" fill={fillSoft} fillOpacity={0.28} />
        </svg>
      );
    case 'charity':
      return (
        <svg {...common}>
          <path d="M12 20.2s-7.2-4.4-7.2-10a4.2 4.2 0 0 1 7.2-2.9A4.2 4.2 0 0 1 19.2 10.2c0 5.6-7.2 10-7.2 10Z" fill={fillSoft} fillOpacity={0.26} />
        </svg>
      );
    case 'snack':
      return (
        <svg {...common}>
          <path d="M5 10h11v4.8a5.2 5.2 0 0 1-5.2 5.2h-.6A5.2 5.2 0 0 1 5 14.8V10Z" fill={fillSoft} fillOpacity={0.26} />
          <path d="M16 11h2a2.5 2.5 0 0 1 0 5h-2" />
          <path d="M8.5 6.8c0-1 .9-1.5.9-2.5M12.2 6.8c0-1 .9-1.5.9-2.5" />
        </svg>
      );
    case 'transport':
      return (
        <svg {...common}>
          <path d="M4 13.8 5.6 8.3A2.2 2.2 0 0 1 7.7 6.8h8.6a2.2 2.2 0 0 1 2.1 1.5L20 13.8v4.7h-2.2V17H6.2v1.5H4v-4.7Z" fill={fillSoft} fillOpacity={0.24} />
          <circle cx="7.8" cy="13.8" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="16.2" cy="13.8" r="1.2" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'bill':
      return (
        <svg {...common}>
          <path d="M13.2 3L5.5 13.2h5.8L10.6 21l7.9-10.4h-5.8L13.2 3Z" fill={fillSoft} fillOpacity={0.26} />
        </svg>
      );
    case 'home':
      return (
        <svg {...common}>
          <path d="M3.5 10.5 12 3.5l8.5 7V19.5a1.5 1.5 0 0 1-1.5 1.5h-4.5v-5.8h-5V21H5a1.5 1.5 0 0 1-1.5-1.5v-9Z" fill={fillSoft} fillOpacity={0.24} />
        </svg>
      );
    case 'health':
      return (
        <svg {...common}>
          <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" fill={fillSoft} fillOpacity={0.22} />
          <path d="M12 8v8M8 12h8" strokeWidth={2.3} />
        </svg>
      );
    case 'shopping':
      return (
        <svg {...common}>
          <path d="M5 8.5h14l-1.2 10.2a2.2 2.2 0 0 1-2.2 1.8H8.4a2.2 2.2 0 0 1-2.2-1.8L5 8.5Z" fill={fillSoft} fillOpacity={0.25} />
          <path d="M8.8 8.5V6.6a3.2 3.2 0 0 1 6.4 0v1.9" />
        </svg>
      );
    case 'subscription':
      return (
        <svg {...common}>
          <path d="M5 12.5a7 7 0 0 1 14 0" />
          <path d="M8.5 15a3.8 3.8 0 0 1 7 0" />
          <circle cx="12" cy="18" r="1.5" fill="currentColor" stroke="none" />
          <path d="M2.5 9.8a11.2 11.2 0 0 1 19 0" strokeOpacity={0.65} />
        </svg>
      );
    case 'salary':
      return (
        <svg {...common}>
          <rect x="3" y="5.5" width="18" height="13" rx="3" fill={fillSoft} fillOpacity={0.22} />
          <circle cx="12" cy="12" r="2.8" fill={fillSoft} fillOpacity={0.35} />
          <path d="M6.5 9v6M17.5 9v6" />
        </svg>
      );
    case 'bonus':
      return (
        <svg {...common}>
          <rect x="4" y="10" width="16" height="10" rx="2.5" fill={fillSoft} fillOpacity={0.24} />
          <path d="M3 10h18v-2.4A1.6 1.6 0 0 0 19.4 6H4.6A1.6 1.6 0 0 0 3 7.6V10ZM12 6v14" />
          <path d="M12 6c-1.5-2.5-4.5-2.2-4.5-.2C7.5 7 10 6 12 6ZM12 6c1.5-2.5 4.5-2.2 4.5-.2C16.5 7 14 6 12 6Z" />
        </svg>
      );
    case 'freelance':
      return (
        <svg {...common}>
          <rect x="3.5" y="5" width="17" height="11.5" rx="2.5" fill={fillSoft} fillOpacity={0.24} />
          <path d="M2 19.5h20" />
          <path d="M9.5 10.8h5" />
        </svg>
      );
    case 'saving':
      return (
        <svg {...common}>
          <path d="M5 18.5h14M6.5 18.5V10a5.5 5.5 0 0 1 11 0v8.5Z" fill={fillSoft} fillOpacity={0.24} />
          <path d="M12 9.2v4.8M9.6 11.6h4.8" strokeWidth={2.1} />
        </svg>
      );
    case 'target':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" fill={fillSoft} fillOpacity={0.18} />
          <circle cx="12" cy="12" r="4.8" />
          <circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'shield':
      return (
        <svg {...common}>
          <path d="M12 3 5 6v5.5c0 4.6 3 8 7 9.5 4-1.5 7-4.9 7-9.5V6l-7-3Z" fill={fillSoft} fillOpacity={0.24} />
          <path d="m9.5 12 1.8 1.8 3.5-3.8" strokeWidth={2.1} />
        </svg>
      );
    case 'plane':
      return (
        <svg {...common}>
          <path d="M3 12l18-7-4 15-4.5-5.5L8 17v-4.5L3 12Z" fill={fillSoft} fillOpacity={0.26} />
        </svg>
      );
    case 'spark':
    case 'other':
      return (
        <svg {...common}>
          <rect x="4" y="4" width="6.8" height="6.8" rx="2" fill={fillSoft} fillOpacity={0.24} />
          <rect x="13.2" y="4" width="6.8" height="6.8" rx="2" />
          <rect x="4" y="13.2" width="6.8" height="6.8" rx="2" />
          <rect x="13.2" y="13.2" width="6.8" height="6.8" rx="2" fill={fillSoft} fillOpacity={0.24} />
        </svg>
      );
    case 'eye':
      return (
        <svg {...common}>
          <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
          <circle cx="12" cy="12" r="2.6" fill={fillSoft} fillOpacity={0.28} />
        </svg>
      );
    case 'eye-off':
      return (
        <svg {...common}>
          <path d="M3 3l18 18" />
          <path d="M10.6 6.2A9.8 9.8 0 0 1 12 6c6 0 9.5 6 9.5 6a16.8 16.8 0 0 1-3.1 3.9M6.7 6.7C4.2 8.3 2.5 12 2.5 12s3.5 6 9.5 6c1.5 0 2.9-.3 4.1-.9" />
        </svg>
      );
    case 'chevron-up':
      return <svg {...common}><path d="m6 15 6-6 6 6" /></svg>;
    case 'chevron-down':
      return <svg {...common}><path d="m6 9 6 6 6-6" /></svg>;
    case 'chevron-left':
      return <svg {...common}><path d="m15 6-6 6 6 6" /></svg>;
    case 'chevron-right':
      return <svg {...common}><path d="m9 6 6 6-6 6" /></svg>;
    case 'search':
      return <svg {...common}><circle cx="11" cy="11" r="6.8" /><path d="m20 20-3.8-3.8" /></svg>;
    case 'close':
      return <svg {...common}><path d="M6 6l12 12M18 6 6 18" /></svg>;
    case 'edit':
      return <svg {...common}><path d="M15.2 4.8a2.1 2.1 0 0 1 3 3L8.5 17.5 4 19l1.5-4.5 9.7-9.7Z" /></svg>;
    case 'trash':
      return <svg {...common}><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M7 7l1 13h8l1-13" /></svg>;
    case 'check':
      return <svg {...common}><path d="m5 12.5 4.5 4.5L19 7.5" strokeWidth={2.4} /></svg>;
    case 'sync':
      return <svg {...common}><path d="M20 11a8 8 0 0 0-14.7-4.4L4 8.5M4 4v4.5h4.5" /><path d="M4 13a8 8 0 0 0 14.7 4.4L20 15.5M20 20v-4.5h-4.5" /></svg>;
    case 'cloud-off':
      return <svg {...common}><path d="M3 3l18 18M7.5 18h9.2a4.3 4.3 0 0 0 1.3-8.4M5.4 9.6A4.5 4.5 0 0 0 7.5 18" /></svg>;
    case 'download':
      return <svg {...common}><path d="M12 4v11m0 0-4-4m4 4 4-4M4 19h16" /></svg>;
    case 'upload':
      return <svg {...common}><path d="M12 15V4m0 0-4 4m4-4 4 4M4 19h16" /></svg>;
    case 'sun':
      return <svg {...common}><circle cx="12" cy="12" r="4" fill={fillSoft} fillOpacity={0.22} /><path d="M12 2.5v2M12 19.5v2M4.5 4.5l1.4 1.4M18.1 18.1l1.4 1.4M2.5 12h2M19.5 12h2M4.5 19.5l1.4-1.4M18.1 5.9l1.4-1.4" /></svg>;
    case 'moon':
      return <svg {...common}><path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10Z" fill={fillSoft} fillOpacity={0.24} /></svg>;
    case 'alert':
      return <svg {...common}><path d="M12 4 3 19.5h18L12 4Z" fill={fillSoft} fillOpacity={0.2} /><path d="M12 10v4.2" /><circle cx="12" cy="16.8" r="0.95" fill="currentColor" stroke="none" /></svg>;
    case 'trend-up':
      return <svg {...common}><path d="M4 16 10 10l4 4 6-6M15 8h5v5" /></svg>;
    case 'trend-down':
      return <svg {...common}><path d="M4 8l6 6 4-4 6 6M15 16h5v-5" /></svg>;
    case 'filter':
      return <svg {...common}><path d="M4 6h16M7 12h10M10 18h4" /></svg>;
    case 'star':
      return <svg {...common}><path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8 6.8 19.6l1-5.8-4.3-4.1 5.9-.9L12 3.5Z" fill={filled ? 'currentColor' : 'none'} /></svg>;
    case 'backspace':
      return <svg {...common}><path d="M20 6H9l-6 6 6 6h11a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1Z" /><path d="m12 9.5 5 5M17 9.5l-5 5" /></svg>;
    case 'grid-heat':
      return (
        <svg {...common}>
          <rect x="3.5" y="3.5" width="4.5" height="4.5" rx="1.2" fill="currentColor" fillOpacity={0.3} stroke="none" />
          <rect x="9.75" y="3.5" width="4.5" height="4.5" rx="1.2" fill="currentColor" fillOpacity={0.9} stroke="none" />
          <rect x="16" y="3.5" width="4.5" height="4.5" rx="1.2" fill="currentColor" fillOpacity={0.55} stroke="none" />
          <rect x="3.5" y="9.75" width="4.5" height="4.5" rx="1.2" fill="currentColor" fillOpacity={0.85} stroke="none" />
          <rect x="9.75" y="9.75" width="4.5" height="4.5" rx="1.2" fill="currentColor" fillOpacity={0.4} stroke="none" />
          <rect x="16" y="9.75" width="4.5" height="4.5" rx="1.2" fill="currentColor" fillOpacity={0.95} stroke="none" />
          <rect x="3.5" y="16" width="4.5" height="4.5" rx="1.2" fill="currentColor" fillOpacity={0.45} stroke="none" />
          <rect x="9.75" y="16" width="4.5" height="4.5" rx="1.2" fill="currentColor" fillOpacity={0.7} stroke="none" />
          <rect x="16" y="16" width="4.5" height="4.5" rx="1.2" fill="currentColor" fillOpacity={0.25} stroke="none" />
        </svg>
      );
    case 'sigma':
      return (
        <svg {...common}>
          <path d="M18 5H7l6 7-6 7h11" strokeWidth={2.2} />
        </svg>
      );
    case 'mic':
      return (
        <svg {...common}>
          <rect x="9" y="3" width="6" height="11" rx="3" fill={fillSoft} fillOpacity={0.28} />
          <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0" />
          <path d="M12 18v3M9 21h6" />
        </svg>
      );
    case 'layers':
      return (
        <svg {...common}>
          <path d="m12 3 9 4.8-9 4.8-9-4.8L12 3Z" fill={fillSoft} fillOpacity={0.25} />
          <path d="m3 12.2 9 4.8 9-4.8" />
          <path d="m3 16.5 9 4.8 9-4.8" />
        </svg>
      );
    case 'camera':
      return (
        <svg {...common}>
          <path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h2l1.4-2h4.2l1.4 2h2A2.5 2.5 0 0 1 20 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-9Z" fill={fillSoft} fillOpacity={softOpacity} />
          <circle cx="12" cy="13" r="3.4" fill={fillSoft} fillOpacity={0.28} />
        </svg>
      );
    case 'users':
      return (
        <svg {...common}>
          <circle cx="9" cy="8.5" r="3" fill={fillSoft} fillOpacity={0.26} />
          <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
          <circle cx="16.5" cy="9.5" r="2.3" />
          <path d="M16.5 14a4.2 4.2 0 0 1 4 4.5" />
        </svg>
      );
    case 'send':
      return (
        <svg {...common}>
          <path d="M21 3 10 14" />
          <path d="m21 3-6.5 18-3.5-7-7-3.5L21 3Z" fill={fillSoft} fillOpacity={0.22} />
        </svg>
      );
    case 'copy':
      return (
        <svg {...common}>
          <rect x="9" y="9" width="11" height="11" rx="2.2" fill={fillSoft} fillOpacity={softOpacity} />
          <path d="M6 15H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1" />
        </svg>
      );
    case 'grip':
      return (
        <svg {...common}>
          <circle cx="9" cy="6.5" r="1.25" fill="currentColor" stroke="none" />
          <circle cx="15" cy="6.5" r="1.25" fill="currentColor" stroke="none" />
          <circle cx="9" cy="12" r="1.25" fill="currentColor" stroke="none" />
          <circle cx="15" cy="12" r="1.25" fill="currentColor" stroke="none" />
          <circle cx="9" cy="17.5" r="1.25" fill="currentColor" stroke="none" />
          <circle cx="15" cy="17.5" r="1.25" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'nfc':
      return (
        <svg {...common} strokeWidth={1.85}>
          <path d="M7.5 8.5a5 5 0 0 1 0 7" />
          <path d="M11 6a8.5 8.5 0 0 1 0 12" />
          <path d="M14.5 3.5a12 12 0 0 1 0 17" />
        </svg>
      );
  }
};

export const BrandMark: React.FC<{ size?: number }> = ({ size = 40 }) => (
  <img
    src="./app-icon.png"
    width={size}
    height={size}
    alt="Ikon Audit Kehidupan"
    className="rounded-[22%] object-cover shadow-sm"
    style={{ width: size, height: size }}
  />
);
