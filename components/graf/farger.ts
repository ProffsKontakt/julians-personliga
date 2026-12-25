/**
 * Canvas kan inte läsa CSS-variabler, så färgerna står här som värden. Kursen bär skärmens
 * accent. De tre verktygsfärgerna är prövade mot den och mot varandra i alla par på #0d1218:
 * sämst ΔE 10,8 (deuteranopi) och 23,8 (normalseende). Fler än tre verktyg på kursen går inte
 * att hålla isär. En dag nedåt är mörkare än en uppåt, så att staplarna skiljer sig även för
 * den som inte ser rött och grönt. Ändras en färg ska alla prövas om.
 */
export const KURS = '#21b972';
export const NED = '#d8412a';
export const VERKTYGSFARGER = ['#a86200', '#7f5cff', '#e0299a'];
export const HOGST = VERKTYGSFARGER.length;
export const MOT = '#8d949e';
export const TEXT = 'rgba(255,255,255,0.58)';
export const RUTNAT = 'rgba(255,255,255,0.055)';
export const RITAT = 'rgba(255,255,255,0.82)';
