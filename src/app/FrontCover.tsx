const KEY = "ek-panna-opened";
const remember = () => { try { localStorage.setItem(KEY, "1"); } catch { /* private browsing: the cover shows again next time */ } };

/** Asked once, when the app starts. Only a first visit to the plain home page has a cover. Whoever comes by a link to a book or a search is in already. */
export function coverIsClosed() {
  if (location.pathname === "/" && !location.search) { try { return localStorage.getItem(KEY) !== "1"; } catch { return true; } }
  remember();
  return false;
}

export function FrontCover({ onOpen }: { onOpen: () => void }) {
  return (
    <main className="grid min-h-dvh bg-board text-on-board lg:place-items-center lg:bg-shade lg:p-6">
      <div className="grid bg-board p-4 lg:h-[min(48rem,calc(100dvh-3rem))] lg:w-[36rem] lg:p-6">
        <div className="flex flex-col items-center justify-between border-4 border-double border-gold px-6 py-16 text-center">
          <div>
            <h1 className="text-3xl font-semibold">KITABE</h1>
            <hr className="mx-auto my-6 w-24 border-gold" />
            <p className="text-balance">Great novels, told in your language.</p>
          </div>
          <button type="button" onClick={() => { remember(); onOpen(); }} className="btn border-on-board bg-on-board text-board focus-visible:outline-on-board">Open the book</button>
        </div>
      </div>
    </main>
  );
}
