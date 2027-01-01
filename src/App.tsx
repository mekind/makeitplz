import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Layout } from "@/components/Layout";
import { LabProvider } from "@/lib/lab";
import { ToastProvider } from "@/lib/toast";
import { Admin } from "@/pages/Admin";
import { Gallery } from "@/pages/Gallery";
import { Hall } from "@/pages/Hall";
import { NotFound } from "@/pages/NotFound";
import { Plaza } from "@/pages/Plaza";
import { ProposalMine } from "@/pages/ProposalMine";

export function App() {
  return (
    <LabProvider>
      <ToastProvider>
        {/* startTransition 기본값이면 lazy 화면 전환이 주소만 바꾸고 이전 화면을 붙잡아 둔다. */}
        <BrowserRouter useTransitions={false}>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Plaza />} />
              <Route path="gallery" element={<Gallery />} />
              <Route path="gallery/:featureId" element={<Gallery />} />
              <Route path="hall" element={<Hall />} />
              <Route path="admin" element={<Admin />} />
              <Route path="p/:id" element={<ProposalMine />} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </LabProvider>
  );
}
