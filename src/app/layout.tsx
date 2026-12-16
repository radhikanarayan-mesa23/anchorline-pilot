import "./globals.css";
export const metadata = { title: "Anchorline Pilot", description: "News-driven paper trading pilot. Public, read only." };
export default function Root({ children }: { children: React.ReactNode }) { return <html lang="en"><body>{children}</body></html>; }
