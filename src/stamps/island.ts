import { stampSvg } from '../core/tooling/stamp-art';
import type { L10n, StampDef } from '../core/types';

const ocean = { pt: 'Fundo do mar', en: 'Under the sea' };
const island = { pt: 'Na ilha', en: 'On the island' };
const eye = (x: number, y: number) =>
  `<circle cx="${x}" cy="${y}" r="5" fill="#263951" stroke="none"/><circle cx="${x - 1}" cy="${y - 2}" r="1.7" fill="white" stroke="none"/>`;

function stamp(category: L10n, id: string, pt: string, en: string, body: string): StampDef {
  return { category, id, label: { pt, en },
    src: stampSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"
      stroke="#3b3851" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`) };
}

export default [
  stamp(ocean, 'crab', 'Caranguejo', 'Crab', `
    <path d="M27 58Q9 55 7 68m22-1Q9 70 14 84m21-10Q21 79 25 91M73 58q18-3 20 10M71 67q20 3 15 17M65 74q14 5 10 17" fill="none" stroke-width="6"/>
    <path fill="#f37156" d="M30 45Q6 48 5 22l13 6 2-17q18 5 10 34M70 45q24 3 25-23l-13 6-2-17q-18 5-10 34"/>
    <ellipse cx="50" cy="58" rx="33" ry="24" fill="#ff875c"/>
    <circle cx="37" cy="37" r="10" fill="white"/><circle cx="63" cy="37" r="10" fill="white"/>
    ${eye(38, 38)}${eye(62, 38)}
    <path d="M41 59q9 10 18 0" fill="none"/><path d="M29 56h4m34 0h4" stroke="#df4538" stroke-width="6"/>`),
  stamp(ocean, 'shell', 'Concha', 'Seashell', `
    <path fill="#fac5cb" d="M50 86Q35 96 24 83l3-12Q-4 49 9 34q-3-15 17-17Q33 4 50 12q17-8 24 5 20 2 17 17 13 15-18 37l3 12Q65 96 50 86Z"/>
    <path d="M10 35 42 79 26 18m48 0L58 79l32-44M50 13v63" stroke="#c96485" stroke-width="5" fill="none"/>
    <path d="M27 72q23 10 46 0" fill="none"/>`),
  stamp(ocean, 'jellyfish', 'Alforreca', 'Jellyfish', `
    <path d="M25 51c-16 17 12 23-5 36m26-36C29 70 56 77 41 93m20-42c-14 15 14 26 0 38m15-38c-7 12 14 19 5 31" fill="none" stroke="#995ba7" stroke-width="8"/>
    <path fill="#c693e4" d="M9 49a41 41 0 0 1 82 0q-8 15-20 4-9 13-21 1-13 12-21-1-12 11-20-4Z"/>
    <path d="M23 31q4-11 17-13" fill="none" stroke="white" stroke-width="5"/>${eye(35, 38)}${eye(65, 38)}
    <path d="M45 42q5 6 10 0" fill="none"/>`),
  stamp(ocean, 'starfish', 'Estrela-do-mar', 'Starfish', `
    <path fill="#ffae49" d="M50 6Q58 4 65 34q55-2 8 24 20 57-23 21Q7 115 27 58q-47-26 8-24Q42 4 50 6Z"/>
    <path d="M50 23v6m-30 15 7 2m53-2-7 2M33 76l3-5m31 5-3-5" stroke="#fb7340" stroke-width="6"/>
    ${eye(39, 49)}${eye(61, 49)}<path d="M44 60q6 6 12 0" fill="none"/>`),
  stamp(ocean, 'anemonefish', 'Peixe-palhaço', 'Clownfish', `
    <path d="M36 34Q45 9 68 23L67 42M34 69q11 22 32 10L63 61" fill="#f57e37"/>
    <path d="M73 50Q101 17 94 52q6 32-21 3" fill="#ff9d34"/>
    <path d="M5 52Q26 2 80 46v13Q28 98 5 52Z" fill="#ff8c35"/>
    <path d="M28 29q16 22 0 43l12 3q15-24 0-48ZM59 33q9 17 0 37l10-5q7-13 0-26Z" fill="#fffcf4"/>
    ${eye(21, 46)}<path d="M8 57q8 6 13-1" fill="none"/>`),
  stamp(ocean, 'coral', 'Coral', 'Coral', `
    <path d="M49 89V17M49 49Q19 50 22 18m27 48Q9 64 10 44m39 12q28-3 31-36m-26 53q31-2 36-26M31 43l4-16m33 21-4-17"
      stroke="#be5260" stroke-width="15" fill="none"/>
    <path d="M49 89V17M49 49Q19 50 22 18m27 48Q9 64 10 44m39 12q28-3 31-36m-26 53q31-2 36-26M31 43l4-16m33 21-4-17"
      stroke="#ff8972" stroke-width="9" fill="none"/><path d="M18 94q7-19 31-12 20-9 33 12Z" fill="#e4b979"/>`),
  stamp(ocean, 'seaweed', 'Algas', 'Seaweed', `
    <path d="M53 92C-2 77 30 55 8 23c40 9 24 54 45 69Z" fill="#50b9a2"/>
    <path d="M53 91C34 50 80 44 48 5c-27 21 3 54 5 86Z" fill="#93cc55"/>
    <path d="M53 93C48 50 90 61 86 15c24 53-12 43-33 78Z" fill="#3ba88b"/>
    <ellipse cx="51" cy="90" rx="28" ry="6" fill="#e5c28e"/>`),
  stamp(ocean, 'seahorse', 'Cavalo-marinho', 'Seahorse', `
    <path fill="#fb8b44" d="M61 49q38-19 21 19l-26 7M43 18 44 6l12 8L67 7l1 14 15 1-11 18Z"/>
    <path fill="#f9cd58" d="M13 30q6 0 18-11 27-16 38 11c5 15-17 19-9 32 26 42-38 41-28 15 5-11 19 1 10 5 23 6-11-17 2-41Q33 42 28 37l-15 7Z"/>
    ${eye(43, 26)}<path d="m43 52 8 2m-9 8 9 1m-4 9 8-1" stroke="#df8136"/>`),
  stamp(island, 'santana', 'Casa de Santana', 'Santana house', `
    <path fill="#fffbed" d="m11 88 39-77 39 77Z"/><path fill="#bd7939" d="M3 83 48 5h4l45 78-10 5-37-64-37 64Z"/>
    <path d="M12 88 50 22l38 66Z" fill="none" stroke="#c34137" stroke-width="6"/>
    <path d="M40 89V54h20v35" fill="#277aa9" stroke="#c34137" stroke-width="5"/>
    <circle cx="50" cy="41" r="5" fill="#68b5da" stroke="#c34137"/>
    <path d="M24 71h8v9h-8zm44 0h8v9h-8z" fill="#387cac"/><path d="M6 92h88" stroke="#699641" stroke-width="6"/>`),
  stamp(island, 'beacon', 'Farol', 'Lighthouse', `
    <path fill="#fffcf5" d="M25 91 37 31h26l12 60Z"/><path fill="#ea6353" stroke="none" d="M35 41h30l3 12H32ZM30 65h40l3 13H27Z"/>
    <path d="M36 32V18h28v14" fill="#ffd268"/><path d="M30 18 50 5l20 13ZM29 32h42v6H29Z" fill="#e95248"/>
    <path d="M44 90V77q6-8 12 0v13" fill="#365b77"/>
    <path d="M12 17l11 6m-13 7 11-2m66-11-11 6m14 7-11-2" stroke="#f8ab32" stroke-width="5"/>
    <path d="M6 89q11 10 22 0 11 10 22 0 11 10 22 0 11 10 22 0" stroke="#4199c1" fill="none" stroke-width="7"/>`),
  stamp(island, 'islet', 'Ilhéu', 'Islet', `
    <path fill="#739375" d="M4 78 25 49l8-21 10-7 6 8 11 6 9 17 16 6 11 20Z"/>
    <path fill="#6a6369" d="m4 78 21-27 8-5 10 8 6-15 9 6 10 14 15 4 13 15Z"/>
    <path d="m28 63-6 10m18-9-3 8m16-21 6 23m10-6 3 6" stroke="#b09a82"/>
    <path d="M6 81h88M22 90h33m16 0h8" stroke="#4aa5ce" stroke-width="6"/>
    <path d="M63 16q9-2 14 6 5-9 14-9" fill="none"/>`),
  stamp(island, 'cable-car', 'Teleférico', 'Cable car', `
    <path d="M4 25 96 5M48 17v18" stroke-width="6"/><path d="m36 17 23-5" stroke-width="9"/>
    <rect x="11" y="33" width="78" height="55" rx="17" fill="#ed6453"/>
    <path d="M19 62V48q0-7 7-7h48q7 0 7 7v14Z" fill="#baebf6"/><path d="M39 41v21m22-21v21"/>
    <path d="M26 76h48" stroke="#ffda79" stroke-width="5"/>`),
  stamp(island, 'banana-bunch', 'Cacho de bananas', 'Bunch of bananas', `
    <path d="M56 23 62 6l11 2-7 19" fill="#659745"/>
    <path d="M58 25Q25 37 9 20 7 54 61 45" fill="#fac342"/>
    <path d="M59 21Q48 62 7 45q16 41 65 0" fill="#ffdf4f"/>
    <path d="M60 26Q47 75 13 65q18 36 61-19" fill="#ffd046"/>
    <path d="M62 23q9 44-28 62 41 18 45-52Z" fill="#ffdf58"/>
    <path d="M70 25q26 35-2 61 42-6 18-53Z" fill="#f6bd36"/>`),
  stamp(island, 'strelitzia', 'Estrelícia', 'Bird of paradise', `
    <path d="M59 93Q58 66 44 57" fill="none" stroke="#39875c" stroke-width="8"/>
    <path d="M59 95Q25 95 8 67q38 2 51 28Zm1-3q10-29 33-37-2 25-33 37Z" fill="#73b669"/>
    <path d="M33 56 24 10q19 9 21 39L52 7q12 11 2 33L77 17Q76 40 56 50Z" fill="#ff9026"/>
    <path d="M32 54Q46 42 82 38 65 58 50 58" fill="#5663bb"/><path d="M8 55 90 44Q51 76 8 55Z" fill="#318877"/>`),
];
