import "./globals.css";

export const metadata = {
  title: "Jily Enterprises",
  description: "Daily sales, purchases and reports",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
