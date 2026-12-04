import { useState } from 'react';
import womanCoralImg from '../assets/images/char_woman_coral_1796414206090.jpg';
import varsityJacketImg from '../assets/images/char_varsity_jacket_1796414205728.jpg';
import bomberManImg from '../assets/images/char_bomber_man_1796414206406.jpg';

const CHARACTER_IMAGES = {
  woman: {
    src: womanCoralImg,
    fallbackLabel: 'Frontend Learner',
  },
  varsity: {
    src: varsityJacketImg,
    fallbackLabel: 'Mentor',
  },
  bomber: {
    src: bomberManImg,
    fallbackLabel: 'Data Analyst',
  },
};

export function CharacterPortrait({ character, alt, className = '' }) {
  const [hasError, setHasError] = useState(false);
  const meta = CHARACTER_IMAGES[character] || CHARACTER_IMAGES.woman;

  if (hasError) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex items-center justify-center rounded-lg bg-light-surface-container-high/80 border border-light-outline-variant/50 px-3 py-6 text-center ${className}`}
      >
        <span className="font-label text-label-sm text-light-on-primary-container">
          {meta.fallbackLabel}
        </span>
      </div>
    );
  }

  return (
    <img
      src={meta.src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={`object-contain select-none [mask-image:radial-gradient(ellipse_at_center,black_65%,transparent_96%)] ${className}`}
    />
  );
}

export function HeroIllustration() {
  return (
    <div className="relative rounded-lg overflow-hidden border border-light-on-primary-container/20 bg-light-primary-container shadow-lg">
      <div className="relative w-full h-[300px] sm:h-[380px] lg:h-[440px] bg-light-surface-dim overflow-hidden">
        <svg viewBox="0 0 600 440" aria-hidden="true" className="absolute inset-0 w-full h-full block">
          <defs>
            <linearGradient id="heroFigBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#0F121A" />
              <stop offset="100%" stopColor="#241222" />
            </linearGradient>
          </defs>
          <rect width="600" height="440" fill="url(#heroFigBg)" />
          <g opacity="0.12" stroke="#94A3B8" strokeWidth="1">
            <line x1="0" y1="110" x2="600" y2="110" />
            <line x1="0" y1="220" x2="600" y2="220" />
            <line x1="0" y1="330" x2="600" y2="330" />
            <line x1="150" y1="0" x2="150" y2="440" />
            <line x1="300" y1="0" x2="300" y2="440" />
            <line x1="450" y1="0" x2="450" y2="440" />
          </g>
          <path d="M 100 390 A 200 200 0 0 1 500 390 Z" fill="#181C28" opacity="0.85" />
          <path
            d="M 90 175 Q 300 40 510 175"
            fill="none"
            stroke="#FDA4AF"
            strokeWidth="2"
            className="anim-dash [transform-box:fill-box] origin-center"
          />
          <g className="anim-float [transform-box:fill-box] origin-center">
            <rect
              x="234"
              y="28"
              width="132"
              height="40"
              rx="10"
              fill="#181C28"
              stroke="#FDA4AF"
              strokeWidth="1.5"
            />
            <circle cx="256" cy="48" r="7" fill="#BE123C" />
            <rect x="272" y="41" width="76" height="6" rx="3" fill="#F8FAFC" />
            <rect x="272" y="52" width="48" height="5" rx="2.5" fill="#CBD5E1" opacity="0.7" />
          </g>
          <g className="anim-float-reverse [transform-box:fill-box] origin-center">
            <rect
              x="42"
              y="74"
              width="108"
              height="34"
              rx="9"
              fill="#181C28"
              stroke="#3B182D"
              strokeWidth="1.5"
            />
            <circle cx="62" cy="91" r="6" fill="#F5D0FE" />
            <rect x="76" y="87" width="58" height="7" rx="3.5" fill="#F8FAFC" />
          </g>
          <g className="anim-float [transform-box:fill-box] origin-center">
            <rect
              x="450"
              y="74"
              width="108"
              height="34"
              rx="9"
              fill="#181C28"
              stroke="#3B182D"
              strokeWidth="1.5"
            />
            <circle cx="470" cy="91" r="6" fill="#FDA4AF" />
            <rect x="484" y="87" width="58" height="7" rx="3.5" fill="#F8FAFC" />
          </g>
          <rect x="64" y="408" width="472" height="10" rx="5" fill="#2A3044" />
        </svg>

        <div className="relative z-10 h-full flex items-end justify-center gap-2 sm:gap-4 px-4 sm:px-6 pb-5 sm:pb-8">
          <CharacterPortrait
            character="woman"
            alt="SkillBridge learner in coral top and maroon trousers"
            className="h-[185px] sm:h-[250px] lg:h-[296px] w-auto anim-float drop-shadow-md"
          />
          <CharacterPortrait
            character="varsity"
            alt="SkillBridge mentor in red varsity jacket waving"
            className="h-[195px] sm:h-[265px] lg:h-[312px] w-auto anim-float-reverse drop-shadow-md"
          />
          <CharacterPortrait
            character="bomber"
            alt="SkillBridge peer in navy bomber jacket"
            className="h-[188px] sm:h-[254px] lg:h-[298px] w-auto anim-float drop-shadow-md"
          />
        </div>
      </div>

      <div className="bg-light-primary-container/95 px-5 py-4 flex items-center justify-between gap-4 border-t border-light-on-primary-container/20">
        <div>
          <p className="font-title text-title-md text-light-on-primary">
            Dhaka &amp; Chattogram Spring Cohort
          </p>
          <p className="font-body text-body-sm text-light-on-primary-container">
            Live portfolio reviews every Thursday evening
          </p>
        </div>
        <span className="inline-flex items-center px-3 py-1 rounded-full bg-light-secondary text-light-on-secondary font-label text-label-md shrink-0">
          Enrolling
        </span>
      </div>
    </div>
  );
}

export function TrackCardArtwork({ character }) {
  if (character === 'woman') {
    return (
      <div className="relative w-full h-48 bg-light-surface-dim overflow-hidden">
        <svg viewBox="0 0 380 192" aria-hidden="true" className="absolute inset-0 w-full h-full block">
          <rect width="380" height="192" fill="#0F121A" />
          <rect x="132" y="20" width="224" height="134" rx="10" fill="#181C28" stroke="#2D3348" strokeWidth="1.5" />
          <circle cx="148" cy="34" r="4" fill="#BE123C" />
          <circle cx="160" cy="34" r="4" fill="#FDA4AF" />
          <circle cx="172" cy="34" r="4" fill="#F5D0FE" />
          <g className="anim-float [transform-box:fill-box] origin-center">
            <rect x="150" y="48" width="90" height="44" rx="6" fill="#3B182D" stroke="#FDA4AF" strokeWidth="1" />
            <rect x="250" y="48" width="88" height="44" rx="6" fill="#222738" />
          </g>
          <rect x="150" y="104" width="188" height="10" rx="5" fill="#BE123C" opacity="0.85" />
          <rect x="150" y="122" width="132" height="8" rx="4" fill="#CBD5E1" opacity="0.5" />
        </svg>
        <CharacterPortrait
          character="woman"
          alt="Frontend developer character"
          className="absolute left-3 bottom-0 h-44 w-auto anim-float-reverse"
        />
      </div>
    );
  }

  if (character === 'bomber') {
    return (
      <div className="relative w-full h-48 bg-light-surface-dim overflow-hidden">
        <svg viewBox="0 0 380 192" aria-hidden="true" className="absolute inset-0 w-full h-full block">
          <rect width="380" height="192" fill="#0F121A" />
          <rect x="132" y="20" width="224" height="136" rx="10" fill="#181C28" stroke="#2D3348" strokeWidth="1.5" />
          <g className="anim-float [transform-box:fill-box] origin-center">
            <rect x="156" y="102" width="24" height="36" rx="4" fill="#3B182D" />
            <rect x="194" y="80" width="24" height="58" rx="4" fill="#BE123C" />
            <rect x="232" y="60" width="24" height="78" rx="4" fill="#FDA4AF" />
            <rect x="270" y="44" width="24" height="94" rx="4" fill="#F5D0FE" />
            <rect x="308" y="68" width="24" height="70" rx="4" fill="#BE123C" />
          </g>
          <path
            d="M 156 98 L 206 76 L 244 56 L 282 40 L 320 64"
            fill="none"
            stroke="#F8FAFC"
            strokeWidth="2"
            className="anim-dash [transform-box:fill-box] origin-center"
          />
        </svg>
        <CharacterPortrait
          character="bomber"
          alt="Data analyst character"
          className="absolute left-3 bottom-0 h-44 w-auto anim-float-reverse"
        />
      </div>
    );
  }

  return (
    <div className="relative w-full h-48 bg-light-surface-dim overflow-hidden">
      <svg viewBox="0 0 380 192" aria-hidden="true" className="absolute inset-0 w-full h-full block">
        <rect width="380" height="192" fill="#0F121A" />
        <rect x="132" y="20" width="224" height="136" rx="10" fill="#181C28" stroke="#2D3348" strokeWidth="1.5" />
        <g className="anim-float [transform-box:fill-box] origin-center">
          <rect x="150" y="38" width="84" height="96" rx="8" fill="#222738" stroke="#FDA4AF" strokeWidth="1.2" />
          <rect x="162" y="52" width="60" height="32" rx="5" fill="#BE123C" />
          <rect x="162" y="92" width="44" height="6" rx="3" fill="#F8FAFC" />
          <rect x="162" y="106" width="56" height="6" rx="3" fill="#CBD5E1" opacity="0.6" />
        </g>
        <g className="anim-float-reverse [transform-box:fill-box] origin-center">
          <circle cx="276" cy="58" r="14" fill="#BE123C" />
          <circle cx="310" cy="58" r="14" fill="#FDA4AF" />
          <circle cx="293" cy="88" r="14" fill="#F5D0FE" />
          <path
            d="M 256 122 Q 292 102 328 122"
            fill="none"
            stroke="#FDA4AF"
            strokeWidth="2"
            className="anim-dash [transform-box:fill-box] origin-center"
          />
        </g>
      </svg>
      <CharacterPortrait
        character="varsity"
        alt="Product designer character"
        className="absolute left-2 bottom-0 h-44 w-auto anim-float"
      />
    </div>
  );
}
