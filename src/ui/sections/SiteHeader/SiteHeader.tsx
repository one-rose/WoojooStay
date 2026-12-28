import type { Locale, SiteHeaderContent } from "@/core";
import { BrandSwitch } from "../../brand";
import { Button, Container } from "../../components";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { MobileMenu } from "./MobileMenu";
import "./site-header.css";

export function SiteHeader({ content, locale }: { content: SiteHeaderContent; locale: Locale }) {
  return (
    <header className="header">
      <Container className="header__inner">
        <BrandSwitch home="#top" homeLabel="WOOJOO STAY" className="header__logo" />
        <nav className="header__nav" aria-label={content.navLabel}>
          {content.nav.map((link) => (
            <a key={link.href} href={link.href}>
              {link.label}
            </a>
          ))}
        </nav>
        <LanguageSwitcher current={locale} />
        <Button href={content.app.href} size="sm" variant="ghost" className="header__app">
          {content.app.label}
        </Button>
        <Button href={content.cta.href} size="sm">
          {content.cta.label}
        </Button>
        <MobileMenu content={content} />
      </Container>
    </header>
  );
}
