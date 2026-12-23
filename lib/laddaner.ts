'use client';

/**
 * Lämnar över en fil till användaren.
 *
 * En app på iPhones hemskärm kan inte ladda ner filer på vanligt vis. Där
 * öppnas delningsbladet i stället, med "Spara i Filer". Måste anropas direkt
 * i ett klick, annars vägrar Safari. Svarar `false` när bladet stängdes.
 */
export async function laddaNer(fil: File): Promise<boolean> {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [fil] })) {
    try {
      await navigator.share({ files: [fil] });
      return true;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return false;
      // Delning kan vara avstängd. Då får den vanliga vägen försöka.
    }
  }
  const url = URL.createObjectURL(fil);
  const a = document.createElement('a');
  a.href = url;
  a.download = fil.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}
