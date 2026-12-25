export const languageName = (code: string) => new Intl.DisplayNames(["en"], { type: "language" }).of(code.split("-")[0]!) ?? code;
