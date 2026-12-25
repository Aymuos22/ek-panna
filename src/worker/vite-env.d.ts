interface ImportMeta { readonly env: { readonly DEV: boolean } }
declare module "*?raw" {
  const text: string;
  export default text;
}
