/**
 * Canvas kan inte läsa CSS-variabler, så färgerna står här som värden. Kursen bär skärmens
 * accent. De tre verktygsfärgerna är prövade mot den och mot varandra i alla par på #0d1218:
 * sämst ΔE 9,4 (deuteranopi) och 19,2 (normalseende). En fjärde klarade inte provet, och
 * därför ryms högst tre verktyg på kursen. Ändras en färg ska alla prövas om.
 */
export const KURS = '#0aa6c4';
export const NED = '#ff6b4a';
export const VERKTYGSFARGER = ['#c98500', '#8a6ff0', '#d64f86'];
export const HOGST = VERKTYGSFARGER.length;
export const MOT = '#8d949e';
export const TEXT = 'rgba(255,255,255,0.58)';
export const RUTNAT = 'rgba(255,255,255,0.055)';
export const RITAT = 'rgba(255,255,255,0.82)';
