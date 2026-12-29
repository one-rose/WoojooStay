import type { Locale, SiteHeaderContent } from "@/core";
import { BrandSwitch } from "../../brand";
import { Container } from "../../components";
import { HeaderActions } from "./HeaderActions";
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
        <HeaderActions content={content} />
        <MobileMenu content={content} />
      </Container>
    </header>
  );
}
