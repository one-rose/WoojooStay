import { companyLine, type SiteFooterContent } from "@/core";
import { DuoMark, Logo } from "../../brand";
import { Button, Container } from "../../components";
import "./site-footer.css";

export function SiteFooter({ content }: { content: SiteFooterContent }) {
  /** 사업자 정보 — core/legal 의 COMPANY 를 채우면 나온다 */
  const company = companyLine();
  return (
    <footer className="footer" id="partner">
      <Container>
        <div className="footer__top block-narrow">
          <div>
            <Logo tone="footer" />
            <p className="footer__os">{content.descriptor}</p>
          </div>
          <Button href={content.cta.href} size="xl">
            <DuoMark /> {content.cta.label}
          </Button>
        </div>
        <p className="footer__tag">
          {content.slogan}
          <br />
          <b>{content.keywords}</b>
        </p>
        <p className="footer__copy">
          {content.copyright}
          {content.legal.map((l) => (
            <span key={l.href}>
              {" | "}
              <a href={l.href}>{l.label}</a>
            </span>
          ))}
        </p>
        {company && <p className="footer__copy">{company}</p>}
      </Container>
    </footer>
  );
}
