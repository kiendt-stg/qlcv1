import React from 'react';

interface VnptLogoProps {
  className?: string;
}

export const VnptLogo: React.FC<VnptLogoProps> = ({ className = 'w-full h-full' }) => (
  <svg viewBox="0 0 120 126" className={className} xmlns="http://www.w3.org/2000/svg" aria-label="Logo VNPT">
    <g fill="#005AAB">
      <path d="M 22 65 C 12 43, 27 16, 56 12 C 74 9, 89 18, 93 30 C 80 39, 64 58, 49 82 C 42 93, 30 96, 26 86 C 23 79, 31 64, 41 49 C 47 40, 46 31, 37 31 C 26 31, 18 46, 22 65 Z" />
      <path d="M 79 13 C 96 12, 108 21, 103 34 C 99 45, 83 62, 62 79 C 76 62, 91 43, 95 32 C 98 23, 90 17, 79 13 Z" />
      <path d="M 99 44 C 107 62, 96 86, 72 91 C 63 93, 55 92, 49 90 C 65 82, 84 63, 99 44 Z" />
      <text
        x="60"
        y="118"
        textAnchor="middle"
        fontFamily="Inter, Arial, Helvetica, sans-serif"
        fontWeight="700"
        fontSize="22"
        letterSpacing="5.5"
        fill="#005AAB"
      >
        VNPT
      </text>
    </g>
  </svg>
);
