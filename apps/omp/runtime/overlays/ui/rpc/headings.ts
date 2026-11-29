// Super's Thinking row is plain text. Unwrap leading bold summary titles,
// then leave prose (including code and inline Markdown) alone
export class SummaryHeadings {
  #pending = "";
  #prose = false;

  push(delta: string, final = false): string {
    if (this.#prose) return delta;
    let text = this.#pending + delta;
    this.#pending = "";
    let result = "";
    while (text) {
      const title = text.trimStart();
      result += text.slice(0, text.length - title.length);
      if (!title) break;
      const match = /^\*\*([^\s*](?:[^*\r\n]*?[^\s*])?)\*\*/.exec(title);
      if (!match) {
        // The opening or closing pair may be split across two RPC deltas
        if (!final && /^(?:\*|\*\*[^*\r\n]*\*?)$/.test(title)) {
          this.#pending = title;
          break;
        }
        this.#prose = true;
        return result + title;
      }
      result += match[1];
      text = title.slice(match[0].length);
    }
    return result;
  }

  finish(): string {
    return this.push("", true);
  }
}
