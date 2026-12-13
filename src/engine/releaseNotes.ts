export interface ReleaseNoteItem {
  /** Bold lead from "**Title**: rest", or null when the bullet has no bold lead */
  title: string | null;
  text: string;
}

export interface ParsedReleaseNotes {
  items: ReleaseNoteItem[];
  /** Blockquote lines ("> ...") such as manual steps for the Apps Script */
  notes: string[];
}

// Inline markdown is not rendered in the app: drop the markers, keep the words
function stripInline(s: string): string {
  return s
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Turns GitHub release markdown into display items: each "- " bullet becomes one item,
 * with a leading "**Title**:" split off as its title. Headings are dropped (the version
 * is shown separately) and "> " lines are kept as notes.
 */
export function parseReleaseNotes(markdown: string): ParsedReleaseNotes {
  const items: ReleaseNoteItem[] = [];
  const notes: string[] = [];

  for (const raw of markdown.replace(/\r/g, '').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;

    if (line.startsWith('>')) {
      const note = stripInline(line.replace(/^>\s*/, ''));
      if (note) notes.push(note);
      continue;
    }

    const bullet = line.match(/^[-*]\s+(.*)$/);
    if (bullet) {
      const body = bullet[1];
      const lead = body.match(/^\*\*(.+?)\*\*\s*[:\-–]?\s*(.*)$/);
      if (lead) {
        items.push({
          title: stripInline(lead[1]).replace(/[:.]$/, ''),
          text: stripInline(lead[2]),
        });
      } else {
        items.push({ title: null, text: stripInline(body) });
      }
      continue;
    }

    // A wrapped continuation line belongs to the previous bullet
    const last = items[items.length - 1];
    if (last) last.text = `${last.text} ${stripInline(line)}`.trim();
    else items.push({ title: null, text: stripInline(line) });
  }

  return { items, notes };
}
