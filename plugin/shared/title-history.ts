export const TITLE_HISTORY_KEY='session-navigator.title-history';
export function knownSessionTitles(current:string|undefined,metadata?:Readonly<Record<string,unknown>>){
 const stored=metadata?.[TITLE_HISTORY_KEY];
 return [...new Set([...(current?[current]:[]),...(Array.isArray(stored)?stored.filter((title):title is string=>typeof title==='string'&&!!title):[])])];
}
