import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ModalBackdrop } from "../features/dashboard/ModalBackdrop";
import { useDialog } from "./useDialog";

function Dialog({ close, alert = false }: { close: () => void; alert?: boolean }) {
  const ref = useDialog(close, alert);
  return <ModalBackdrop alert={alert}><section ref={ref} role={alert ? "alertdialog" : "dialog"} aria-modal="true" aria-label={alert ? "Alarm" : "Editor"}>
    <input aria-label={alert ? "Alarm field" : "Editor field"} />
    <button onClick={close}>{alert ? "Acknowledge" : "Close editor"}</button>
  </section></ModalBackdrop>;
}
function Harness({ alarm = false }: { alarm?: boolean }) {
  const [open, setOpen] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  return <><button onClick={() => setOpen(true)}>Open editor</button>
    {open ? <Dialog close={() => setOpen(false)} /> : null}
    {alarm && !acknowledged ? <Dialog alert close={() => setAcknowledged(true)} /> : null}</>;
}

describe("modal focus lifecycle", () => {
  it("traps focus, makes the background inert, and restores the opener", async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness />);
    const opener = screen.getByRole("button", { name: "Open editor" });
    await user.click(opener);
    expect(container.inert).toBe(true);
    expect(screen.getByLabelText("Editor field")).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Close editor" })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(container.inert).toBeFalsy();
    expect(opener).toHaveFocus();
  });
  it("gives an alarm priority over an editor until acknowledgement", async () => {
    const user = userEvent.setup();
    const { container, rerender } = render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Open editor" }));
    rerender(<Harness alarm />);
    expect(screen.getByLabelText("Alarm field")).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Acknowledge" }));
    expect(screen.getByLabelText("Editor field")).toHaveFocus();
    expect(container.inert).toBe(true);
    await user.keyboard("{Escape}");
    expect(container.inert).toBeFalsy();
    expect(screen.getByRole("button", { name: "Open editor" })).toHaveFocus();
  });
});
