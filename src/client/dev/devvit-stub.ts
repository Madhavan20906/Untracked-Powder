// Preview stand-ins for @devvit/web/client. Logs effects instead of performing them.
export const context = undefined;
export const requestExpandedMode = (_e: MouseEvent, entry: string) => { console.log('[preview] requestExpandedMode', entry); location.search = location.search.replace('view=inline', 'view=game'); };
export const navigateTo = (url: string) => console.log('[preview] navigateTo', url);
export const showLoginPrompt = () => console.log('[preview] showLoginPrompt');
export const connectRealtime = () => ({ disconnect: async () => undefined });
export const disconnectRealtime = () => undefined;
export const canRunAsUser = async (_e: Event) => true;
