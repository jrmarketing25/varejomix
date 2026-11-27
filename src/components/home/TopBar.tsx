import { Truck } from "lucide-react";
import { Container } from "@/components/ui/Container";

export function TopBar() {
  return (
    <div className="bg-[#6A00FF] text-white text-xs">
      <Container className="flex min-h-9 flex-wrap items-center justify-between gap-2 py-1.5">
        <div className="hidden lg:block lg:w-48" aria-hidden="true" />
        <p className="flex items-center justify-center gap-1.5 text-center font-medium mx-auto lg:mx-0">
          <Truck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Entrega para todo o Brasil via Melhor Envio</span>
        </p>
        <nav
          aria-label="Atendimento rápido"
          className="hidden sm:flex items-center gap-3 text-white/95"
        >
          <a
            href="#ajuda"
            className="hover:underline underline-offset-2 transition-opacity hover:opacity-90"
          >
            Acompanhe seu pedido
          </a>
          <span className="text-white/50" aria-hidden="true">
            |
          </span>
          <a
            href="#ajuda"
            className="hover:underline underline-offset-2 transition-opacity hover:opacity-90"
          >
            Central de Ajuda
          </a>
        </nav>
      </Container>
    </div>
  );
}
