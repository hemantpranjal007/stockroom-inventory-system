import PDFDocument from "pdfkit";
import { config } from "../config/index.js";
import { fmtINR } from "../utils/money.js";

export const streamInvoice = (sale, res, shopName) => {
  const doc = new PDFDocument({ margin: 50 });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `inline; filename=${sale.invoice_no}.pdf`);
  doc.pipe(res);

  doc.fontSize(18).text(shopName || config.shop.name, 50, 50);
  if (config.shop.address) doc.fontSize(9).fillColor("#555").text(config.shop.address);
  doc.fillColor("#000").fontSize(22).text("INVOICE", 50, 50, { align: "right" });
  doc.fontSize(10).fillColor("#555")
    .text(sale.invoice_no, { align: "right" })
    .text(new Date(sale.created_at + "Z").toLocaleString("en-IN"), { align: "right" });

  doc.moveDown(2).fillColor("#000").fontSize(12).text(`Billed to: ${sale.customer}`, 50);
  doc.moveDown();
  const y0 = doc.y;
  doc.fontSize(10)
    .text("Item", 50, y0).text("Qty", 320, y0, { width: 40, align: "right" })
    .text("Price", 370, y0, { width: 70, align: "right" }).text("Amount", 450, y0, { width: 90, align: "right" });
  doc.moveTo(50, y0 + 15).lineTo(540, y0 + 15).stroke();
  let y = y0 + 22;
  for (const i of sale.items) {
    doc.text(`${i.name} (${i.sku})`, 50, y, { width: 260 })
      .text(String(i.qty), 320, y, { width: 40, align: "right" })
      .text(fmtINR(i.unit_price_paise), 370, y, { width: 70, align: "right" })
      .text(fmtINR(i.qty * i.unit_price_paise), 450, y, { width: 90, align: "right" });
    y += 20;
  }
  doc.moveTo(50, y).lineTo(540, y).stroke();
  doc.fontSize(13).text(`Total: ${fmtINR(sale.total_paise)}`, 50, y + 10, { width: 490, align: "right" });
  doc.fontSize(9).fillColor("#777").text("Thank you for your business.", 50, y + 50, { align: "center" });
  doc.end();
};
