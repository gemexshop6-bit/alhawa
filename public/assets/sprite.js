const SPRITE = `
<svg width="0" height="0" style="position:absolute" aria-hidden="true">
<defs>
  <linearGradient id="gradStroke" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--acc)"/><stop offset="1" stop-color="var(--acc3)"/></linearGradient>
  <linearGradient id="gBrand" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--acc)"/><stop offset=".55" stop-color="var(--acc2)"/><stop offset="1" stop-color="var(--acc3)"/></linearGradient>
<symbol id="i-wifi" viewBox="0 0 24 24"><path d="M2.5 9a14 14 0 0 1 19 0M6 12.5a9 9 0 0 1 12 0M9.5 16a4.5 4.5 0 0 1 5 0"/><circle cx="12" cy="19.5" r="1.1" fill="currentColor" stroke="none"/></symbol>
<symbol id="i-monitor" viewBox="0 0 24 24"><rect x="2.5" y="4" width="19" height="12.5" rx="2"/><path d="M8 20h8M12 16.5V20"/></symbol>
</defs>
<symbol id="i-home" viewBox="0 0 24 24"><path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z"/></symbol>
<symbol id="i-compass" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M14.8 9.2 13 13l-3.8 1.8L11 11z"/></symbol>
<symbol id="i-gift" viewBox="0 0 24 24"><rect x="3.5" y="9.5" width="17" height="11" rx="2.2"/><path d="M3.5 13.5h17M12 9.5V20.5"/><path d="M12 9.5C10 9.5 7.6 9 7.6 7.2A2.2 2.2 0 0 1 12 6.4a2.2 2.2 0 0 1 4.4.8c0 1.8-2.4 2.3-4.4 2.3z"/></symbol>
<symbol id="i-user" viewBox="0 0 24 24"><circle cx="12" cy="8.5" r="3.8"/><path d="M4.8 20c.6-3.8 3.6-5.8 7.2-5.8s6.6 2 7.2 5.8"/></symbol>
<symbol id="i-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.6"/><path d="M16 16l4 4"/></symbol>
<symbol id="i-bell" viewBox="0 0 24 24"><path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.6 2H4.9z"/><path d="M10 19.5a2 2 0 0 0 4 0"/></symbol>
<symbol id="i-eye" viewBox="0 0 24 24"><path d="M2.8 12S6.4 6.4 12 6.4 21.2 12 21.2 12 17.6 17.6 12 17.6 2.8 12 2.8 12z"/><circle cx="12" cy="12" r="2.6"/></symbol>
<symbol id="i-share" viewBox="0 0 24 24"><path d="M12 15.5V4.5"/><path d="M8 8l4-3.5L16 8"/><path d="M5 14v5.5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V14"/></symbol>
<symbol id="i-heart" viewBox="0 0 24 24"><path d="M12 20s-7.4-4.4-7.4-9.4A4.2 4.2 0 0 1 12 8a4.2 4.2 0 0 1 7.4 2.6c0 5-7.4 9.4-7.4 9.4z"/></symbol>
<symbol id="i-heartfill" viewBox="0 0 24 24"><path d="M12 20.4S3.6 15.5 3.6 9.9A4.9 4.9 0 0 1 12 6.9a4.9 4.9 0 0 1 8.4 3c0 5.6-8.4 10.5-8.4 10.5z"/></symbol>
<symbol id="i-more" viewBox="0 0 24 24"><circle cx="6" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.4" fill="currentColor" stroke="none"/></symbol>
<symbol id="i-back" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></symbol>
<symbol id="i-mic" viewBox="0 0 24 24"><rect x="9" y="3.5" width="6" height="10" rx="3"/><path d="M5.8 11.5a6.2 6.2 0 0 0 12.4 0M12 17.7V21"/></symbol>
<symbol id="i-cam" viewBox="0 0 24 24"><rect x="3" y="7" width="12" height="10" rx="2.4"/><path d="M15 11l6-3v8l-6-3z"/></symbol>
<symbol id="i-coin" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="5.9" fill="none" stroke="rgba(0,0,0,.32)" stroke-width="1.9"/><path d="M12 8.4v7.2" stroke="rgba(0,0,0,.32)" stroke-width="1.9" stroke-linecap="round"/></symbol>
<symbol id="i-send" viewBox="0 0 24 24"><path d="M20 4L3.5 10.5l6.6 2.4L12.6 20z"/></symbol>
<symbol id="i-close" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></symbol>
<symbol id="i-check" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></symbol>
<symbol id="i-users" viewBox="0 0 24 24"><circle cx="9" cy="9" r="3.4"/><path d="M3 19c.5-3.2 3-5 6-5s5.5 1.8 6 5"/><path d="M16 5.6a3.4 3.4 0 0 1 0 6.8M17 14.4c2.2.4 3.7 2 4 4.6"/></symbol>
<symbol id="i-spark" viewBox="0 0 24 24"><path d="M12 3l1.8 5.4L19 10l-5.2 1.6L12 17l-1.8-5.4L5 10l5.2-1.6z"/></symbol>
<symbol id="i-fire" viewBox="0 0 24 24"><path d="M12 3c3 3.4 5.5 6 5.5 9.4A5.5 5.5 0 0 1 12 18a5.5 5.5 0 0 1-5.5-5.6C6.5 9 9 6.4 12 3z"/><path d="M12 18v3"/></symbol>
<symbol id="i-chev" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></symbol>
<symbol id="i-gear" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.1"/><path d="M12 3.6l1.5 2.1 2.6-.5.7 2.5 2.3 1.3-1.2 2.4 1.2 2.4-2.3 1.3-.7 2.5-2.6-.5L12 20.4l-1.5-2.1-2.6.5-.7-2.5L4.9 15l1.2-2.4L4.9 10l2.3-1.3.7-2.5 2.6.5z"/></symbol>
<symbol id="i-wallet" viewBox="0 0 24 24"><rect x="3" y="6.5" width="18" height="13" rx="3"/><path d="M3 10h18"/><circle cx="17" cy="14.5" r="1.3" fill="currentColor" stroke="none"/></symbol>
<symbol id="i-camoff" viewBox="0 0 24 24"><path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h6L15 9.5M15 13.5V16a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2z"/><path d="M15 11l6-3v8l-3-1.5"/><path d="M3 3l18 18"/></symbol>
<symbol id="i-micoff" viewBox="0 0 24 24"><rect x="9" y="3.5" width="6" height="10" rx="3"/><path d="M5.8 11.5a6.2 6.2 0 0 0 12.4 0M12 17.7V21"/><path d="M3.5 3.5l17 17"/></symbol>
<symbol id="i-flip" viewBox="0 0 24 24"><path d="M4 9a8 8 0 0 1 13.5-3.5L20 8"/><path d="M20 4v4.5h-4.5"/><path d="M20 15a8 8 0 0 1-13.5 3.5L4 16"/><path d="M4 20v-4.5h4.5"/></symbol>
<symbol id="i-moon" viewBox="0 0 24 24"><path d="M20 14.5A8.2 8.2 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></symbol>
<symbol id="i-globe" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.6"/><path d="M3.6 12h16.8M12 3.4c2.4 2.4 3.6 5.4 3.6 8.6s-1.2 6.2-3.6 8.6c-2.4-2.4-3.6-5.4-3.6-8.6S9.6 5.8 12 3.4z"/></symbol>
<symbol id="i-shield" viewBox="0 0 24 24"><path d="M12 3.5l7 2.6v5.2c0 4.4-3 7.6-7 9.2-4-1.6-7-4.8-7-9.2V6.1z"/></symbol>
<symbol id="i-logout" viewBox="0 0 24 24"><path d="M14 4.5H6.5a1.5 1.5 0 0 0-1.5 1.5v12a1.5 1.5 0 0 0 1.5 1.5H14"/><path d="M17 8.5l3.5 3.5L17 15.5"/><path d="M20.5 12H10"/></symbol>
<symbol id="i-lock" viewBox="0 0 24 24"><rect x="4.5" y="10.5" width="15" height="10" rx="2.6"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></symbol>
<symbol id="i-help" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.6"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.6 2.3c-.8.5-1.2 1-1.2 1.9"/><circle cx="12" cy="16.6" r="1" fill="currentColor" stroke="none"/></symbol>
<symbol id="i-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></symbol>
<symbol id="i-star" viewBox="0 0 24 24"><path d="M12 3.6l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.8l5.9-.9z"/></symbol>
<symbol id="i-bolt" viewBox="0 0 24 24"><path d="M13.5 3L6 13.2h5L10.5 21 18 10.8h-5z"/></symbol>
<symbol id="i-trend" viewBox="0 0 24 24"><path d="M3.5 16.5l5-5 3.5 3 6-6.5"/><path d="M14 7.5h4.5V12"/></symbol>
<symbol id="i-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.6"/><path d="M12 7.6V12l3 1.8"/></symbol>
<symbol id="i-download" viewBox="0 0 24 24"><path d="M12 4v10"/><path d="M8 10.5l4 4 4-4"/><path d="M4.5 17.5v1.2a1.3 1.3 0 0 0 1.3 1.3h12.4a1.3 1.3 0 0 0 1.3-1.3v-1.2"/></symbol>
<symbol id="i-trash" viewBox="0 0 24 24"><path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l.8 12.2a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4L17.5 7"/></symbol>
<symbol id="i-wave" viewBox="0 0 24 24"><path d="M4 11v2M8 7.5v9M12 4v16M16 8v8M20 10.5v3"/></symbol>
<symbol id="i-crown" viewBox="0 0 24 24"><path d="M4 17.5h16l-1.4-9-4.1 3.6L12 5.5l-2.5 6.6L5.4 8.5z"/></symbol>
<symbol id="i-rotate" viewBox="0 0 24 24"><rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M10.5 18.5h3"/><path d="M2.5 9.5A6.5 6.5 0 0 1 6 4.2"/><path d="M2.2 4.4v5.1h5.1"/></symbol>
<symbol id="i-play" viewBox="0 0 24 24"><path d="M8 5.5l11 6.5-11 6.5z" fill="currentColor" stroke="none"/></symbol>
</svg>`;
document.addEventListener('DOMContentLoaded',()=>{document.body.insertAdjacentHTML('afterbegin',SPRITE);});

const GIFTS = [
  {id:'rose',   name:'وردة',    price:1,    hue:'#FF5C8A'},
  {id:'heart',  name:'قلب',     price:5,    hue:'#FF3D6E'},
  {id:'teddy',  name:'دبدوب',   price:20,   hue:'#E8A96B'},
  {id:'cake',   name:'تورتة',   price:35,   hue:'#FF8FB1'},
  {id:'crown',  name:'تاج',     price:100,  hue:'#FFC63D'},
  {id:'trophy', name:'كأس',     price:250,  hue:'#FFD24A'},
  {id:'lion',   name:'أسد',     price:1000, hue:'#FF8A3D'},
  {id:'rocket', name:'صاروخ',   price:2500, hue:'#7C9CFF'},
  {id:'diamond',name:'ألماس',   price:5000, hue:'#67E8F9'}
];

function giftArt(id,size){
  const s = size||52;
  const A = {
    rose:`<svg viewBox="0 0 100 100" width="${s}" height="${s}"><defs>
      <linearGradient id="rz1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FF7FA8"/><stop offset="1" stop-color="#E3185B"/></linearGradient>
      <linearGradient id="rz2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FF9DBB"/><stop offset="1" stop-color="#F02D6B"/></linearGradient></defs>
      <path d="M50 60 C50 74 47 84 43 92" stroke="#2FA36B" stroke-width="5.5" fill="none" stroke-linecap="round"/>
      <path d="M50 72 C60 66 70 70 73 80 C62 86 52 82 50 72Z" fill="#38B77A"/>
      <path d="M50 66 C42 60 33 63 30 72 C39 78 48 75 50 66Z" fill="#2FA36B"/>
      <g><ellipse cx="50" cy="27" rx="11" ry="15" fill="url(#rz2)"/>
      <ellipse cx="50" cy="27" rx="11" ry="15" fill="url(#rz2)" transform="rotate(72 50 42)"/>
      <ellipse cx="50" cy="27" rx="11" ry="15" fill="url(#rz2)" transform="rotate(144 50 42)"/>
      <ellipse cx="50" cy="27" rx="11" ry="15" fill="url(#rz2)" transform="rotate(216 50 42)"/>
      <ellipse cx="50" cy="27" rx="11" ry="15" fill="url(#rz2)" transform="rotate(288 50 42)"/></g>
      <circle cx="50" cy="42" r="10.5" fill="url(#rz1)"/>
      <circle cx="46.5" cy="38.5" r="3.4" fill="rgba(255,255,255,.55)"/></svg>`,
    heart:`<svg viewBox="0 0 100 100" width="${s}" height="${s}"><defs>
      <linearGradient id="ht1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FF6F9C"/><stop offset=".6" stop-color="#FF2D55"/><stop offset="1" stop-color="#C4123F"/></linearGradient></defs>
      <path d="M50 86 C18 64 10 46 19 33 C27 21 45 22 50 37 C55 22 73 21 81 33 C90 46 82 64 50 86Z" fill="url(#ht1)"/>
      <ellipse cx="34" cy="38" rx="9" ry="6" fill="rgba(255,255,255,.42)" transform="rotate(-28 34 38)"/></svg>`,
    teddy:`<svg viewBox="0 0 100 100" width="${s}" height="${s}"><defs>
      <linearGradient id="td1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E9B57E"/><stop offset="1" stop-color="#B97A44"/></linearGradient></defs>
      <circle cx="25" cy="26" r="12" fill="url(#td1)"/><circle cx="75" cy="26" r="12" fill="url(#td1)"/>
      <circle cx="25" cy="26" r="6" fill="#F6D3A8"/><circle cx="75" cy="26" r="6" fill="#F6D3A8"/>
      <circle cx="50" cy="52" r="30" fill="url(#td1)"/>
      <ellipse cx="50" cy="60" rx="17" ry="13" fill="#F6D3A8"/>
      <circle cx="39" cy="45" r="3.6" fill="#3B2416"/><circle cx="61" cy="45" r="3.6" fill="#3B2416"/>
      <ellipse cx="50" cy="56" rx="4.6" ry="3.4" fill="#3B2416"/>
      <path d="M50 60v4M44 66c2 2.4 10 2.4 12 0" stroke="#3B2416" stroke-width="2.2" fill="none" stroke-linecap="round"/></svg>`,
    cake:`<svg viewBox="0 0 100 100" width="${s}" height="${s}"><defs>
      <linearGradient id="ck1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFB7C9"/><stop offset="1" stop-color="#E85C82"/></linearGradient>
      <linearGradient id="ck2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF1E6"/><stop offset="1" stop-color="#FFC9D8"/></linearGradient></defs>
      <rect x="16" y="56" width="68" height="30" rx="8" fill="url(#ck1)"/>
      <path d="M16 64c6 5 10-4 16 0s10 5 16 0 10-4 16 0 10 5 20 0v-8H16z" fill="url(#ck2)"/>
      <rect x="24" y="40" width="52" height="18" rx="7" fill="url(#ck1)"/>
      <path d="M24 47c5 4 9-3 14 0s9 4 14 0 9-3 14 0 8 4 10 0v-7H24z" fill="url(#ck2)"/>
      <rect x="47" y="24" width="6" height="16" rx="2" fill="#FFF"/>
      <path d="M50 12c4 4 4 9 0 11-4-2-4-7 0-11z" fill="#FFC63D"/>
      <circle cx="34" cy="72" r="3" fill="#FFE9F0"/><circle cx="50" cy="74" r="3" fill="#FFE9F0"/><circle cx="66" cy="72" r="3" fill="#FFE9F0"/></svg>`,
    crown:`<svg viewBox="0 0 100 100" width="${s}" height="${s}"><defs>
      <linearGradient id="cr1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFE08A"/><stop offset=".5" stop-color="#FFC63D"/><stop offset="1" stop-color="#E39B12"/></linearGradient></defs>
      <path d="M18 68 L23 32 L39 47 L50 24 L61 47 L77 32 L82 68 Z" fill="url(#cr1)"/>
      <rect x="18" y="68" width="64" height="12" rx="5" fill="url(#cr1)"/>
      <circle cx="50" cy="34" r="4.6" fill="#FF3D6E"/><circle cx="26" cy="42" r="3.4" fill="#7C5CFF"/><circle cx="74" cy="42" r="3.4" fill="#67E8F9"/>
      <circle cx="34" cy="74" r="2.6" fill="#FFF6D8"/><circle cx="50" cy="74" r="2.6" fill="#FFF6D8"/><circle cx="66" cy="74" r="2.6" fill="#FFF6D8"/>
      <path d="M24 36l4 6" stroke="rgba(255,255,255,.7)" stroke-width="3" stroke-linecap="round"/></svg>`,
    trophy:`<svg viewBox="0 0 100 100" width="${s}" height="${s}"><defs>
      <linearGradient id="tp1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFE9A6"/><stop offset=".5" stop-color="#FFC63D"/><stop offset="1" stop-color="#D98E0B"/></linearGradient></defs>
      <path d="M32 18h36v16a18 18 0 0 1-36 0z" fill="url(#tp1)"/>
      <path d="M32 22H22a10 10 0 0 0 10 12M68 22h10a10 10 0 0 1-10 12" stroke="url(#tp1)" stroke-width="4.6" fill="none" stroke-linecap="round"/>
      <rect x="46" y="50" width="8" height="14" fill="#E5A61A"/>
      <rect x="34" y="64" width="32" height="9" rx="4" fill="url(#tp1)"/>
      <rect x="28" y="73" width="44" height="9" rx="4.5" fill="#C98B10"/>
      <path d="M50 27l2.6 5.6 6 .8-4.4 4.2 1.1 6-5.3-2.9-5.3 2.9 1.1-6-4.4-4.2 6-.8z" fill="#FFF8E2"/></svg>`,
    lion:`<svg viewBox="0 0 100 100" width="${s}" height="${s}"><defs>
      <linearGradient id="ln1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFB15C"/><stop offset="1" stop-color="#E2670F"/></linearGradient>
      <linearGradient id="ln2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFDCAE"/><stop offset="1" stop-color="#F2A75E"/></linearGradient></defs>
      <path d="M50 6 L59 17 L72 11 L74 25 L89 27 L85 41 L97 50 L85 59 L89 73 L74 75 L72 89 L59 83 L50 94 L41 83 L28 89 L26 75 L11 73 L15 59 L3 50 L15 41 L11 27 L26 25 L28 11 L41 17 Z" fill="url(#ln1)"/>
      <circle cx="34" cy="35" r="8.5" fill="#C85F0B"/><circle cx="66" cy="35" r="8.5" fill="#C85F0B"/>
      <circle cx="34" cy="35" r="4.5" fill="#F2A75E"/><circle cx="66" cy="35" r="4.5" fill="#F2A75E"/>
      <circle cx="50" cy="53" r="27" fill="url(#ln2)"/>
      <ellipse cx="50" cy="64" rx="14.5" ry="10" fill="#FFF4E6"/>
      <circle cx="40" cy="48" r="3.6" fill="#3B2416"/><circle cx="60" cy="48" r="3.6" fill="#3B2416"/>
      <path d="M50 55l5.2 4.6H44.8z" fill="#3B2416"/>
      <path d="M50 59.6v4.2M44 66.4c2.8 2.2 9.2 2.2 12 0" stroke="#3B2416" stroke-width="2.3" fill="none" stroke-linecap="round"/></svg>`,
    rocket:`<svg viewBox="0 0 100 100" width="${s}" height="${s}"><defs>
      <linearGradient id="rk1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#C3D2F2"/></linearGradient>
      <linearGradient id="rk2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8DF2B8"/><stop offset="1" stop-color="#FF5A2D"/></linearGradient></defs>
      <path d="M50 10c12 12 15 30 12 46H38c-3-16 0-34 12-46z" fill="url(#rk1)"/>
      <path d="M38 56 26 70l14-2M62 56l12 14-14-2" fill="#7C9CFF"/>
      <circle cx="50" cy="38" r="8" fill="#22304C"/><circle cx="50" cy="38" r="5.4" fill="#67E8F9"/>
      <path d="M44 60h12l-6 22z" fill="url(#rk2)"/>
      <path d="M50 62c3 6 3 12 0 18-3-6-3-12 0-18z" fill="#FFF0B8"/></svg>`,
    diamond:`<svg viewBox="0 0 100 100" width="${s}" height="${s}"><defs>
      <linearGradient id="dm1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#A5F3FC"/><stop offset=".5" stop-color="#38BDF8"/><stop offset="1" stop-color="#6366F1"/></linearGradient>
      <linearGradient id="dm2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E0FBFF"/><stop offset="1" stop-color="#7DD3FC"/></linearGradient></defs>
      <path d="M30 22h40l14 20-34 40L16 42z" fill="url(#dm1)"/>
      <path d="M30 22 34 42h32l4-20z" fill="url(#dm2)" opacity=".85"/>
      <path d="M16 42h68M50 82 34 42M50 82l16-40" stroke="rgba(255,255,255,.55)" stroke-width="1.6" fill="none"/>
      <path d="M30 22l4 20" stroke="rgba(255,255,255,.7)" stroke-width="1.6"/></svg>`
  };
  return A[id]||'';
}
function giftById(id){return GIFTS.find(g=>g.id===id)||GIFTS[0];}
