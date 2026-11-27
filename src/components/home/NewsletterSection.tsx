"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight, Mail } from "lucide-react";
import { z } from "zod";
import { HOME_ASSETS } from "@/config/home-assets";
import { Container } from "@/components/ui/Container";

const newsletterEmailSchema = z
  .string()
  .trim()
  .email("Informe um e-mail válido para continuar.");

export function NewsletterSection() {
  const [email, setEmail] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "error" | "info";
    text: string;
  } | null>(null);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = newsletterEmailSchema.safeParse(email);
    if (!parsed.success) {
      setFeedback({
        type: "error",
        text: parsed.error.issues[0]?.message ?? "E-mail inválido.",
      });
      return;
    }

    setFeedback({
      type: "info",
      text: "Cadastro de newsletter em preparação: será gravado com consentimento LGPD após integração com o backend.",
    });
  };

  return (
    <section aria-labelledby="heading-newsletter" className="py-5">
      <Container>
        <div className="relative overflow-hidden rounded-[14px] bg-[#6A00FF] px-6 py-7 sm:px-10 sm:py-8 text-white">
          <picture className="absolute inset-0 h-full w-full pointer-events-none opacity-30">
            <source
              media="(min-width: 768px)"
              srcSet={HOME_ASSETS.newsletter.desktop}
            />
            <img
              src={HOME_ASSETS.newsletter.mobile}
              alt=""
              width={1920}
              height={210}
              loading="lazy"
              decoding="async"
              aria-hidden="true"
              className="h-full w-full object-cover"
            />
          </picture>

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="flex items-start sm:items-center gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[10px] border border-white/25 bg-white/10">
                <Mail className="h-6 w-6 text-white" aria-hidden="true" />
              </div>
              <div>
                <h2
                  id="heading-newsletter"
                  className="font-display text-lg sm:text-xl font-bold leading-snug"
                >
                  Receba nossas ofertas e novidades!
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-white/90">
                  Cadastre-se e seja o primeiro a saber das promoções exclusivas.
                </p>
              </div>
            </div>

            <div className="w-full lg:max-w-lg">
              <form
                onSubmit={handleSubmit}
                noValidate
                className="flex flex-col sm:flex-row gap-2.5"
              >
                <label htmlFor="newsletter-email" className="sr-only">
                  Informe seu e-mail
                </label>
                <input
                  id="newsletter-email"
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (feedback) setFeedback(null);
                  }}
                  placeholder="Informe seu e-mail"
                  className="w-full min-h-11 flex-1 rounded-[10px] bg-white px-4 py-3 text-sm text-[#0B0F2D] placeholder:text-[#646B84] focus:outline-none focus:ring-2 focus:ring-[#FF7A00]"
                />
                <button
                  type="submit"
                  className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-[10px] bg-[#FF7A00] px-6 py-3 text-sm font-bold text-white hover:bg-[#e56d00] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <span>Quero receber</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </form>

              {feedback && (
                <p
                  role="status"
                  className={`mt-2 text-xs font-medium ${
                    feedback.type === "error"
                      ? "text-[#FFE4CC]"
                      : "text-white/95"
                  }`}
                >
                  {feedback.text}
                </p>
              )}
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}
