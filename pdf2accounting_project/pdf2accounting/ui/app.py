import json
import threading
from pathlib import Path
from PySide6.QtWidgets import (
    QApplication,
    QMainWindow,
    QWidget,
    QVBoxLayout,
    QHBoxLayout,
    QPushButton,
    QLabel,
    QLineEdit,
    QFileDialog,
    QTableWidget,
    QTableWidgetItem,
    QTextEdit,
    QCheckBox,
    QMessageBox,
    QSplitter,
    QComboBox,
)
from PySide6.QtCore import Qt, QObject, Signal
from ..core.pipeline import process_input
from ..core.validator import check_duplicates
from ..automation.smartpro import find_entry_dialog, scan_entry_controls


class Signals(QObject):
    log = Signal(str)
    finished = Signal()


class MainWindow(QMainWindow):
    def __init__(self):
        super().__init__()
        self.setWindowTitle("PDF2Accounting")
        self.resize(1220, 780)
        self.input_path = ""
        self.invoices = []
        self.stop_event = threading.Event()
        self.smartpro_connection = None
        self.signals = Signals()
        self.signals.log.connect(self.append_log)
        self.signals.finished.connect(self.on_finished)

        root = QWidget()
        self.setCentralWidget(root)
        layout = QVBoxLayout(root)

        top = QHBoxLayout()
        self.source_mode = QComboBox()
        self.source_mode.addItem("PDF (.zip/.pdf)", "pdf")
        self.source_mode.addItem("Excel (.xlsx)", "excel")
        self.source_mode.currentIndexChanged.connect(self.on_source_mode_changed)

        self.input_edit = QLineEdit()
        self.input_edit.setPlaceholderText("Chọn file ZIP hoặc PDF chứa hóa đơn")
        browse = QPushButton("Chọn file")
        browse.clicked.connect(self.browse_input)
        process = QPushButton("Đọc dữ liệu")
        process.clicked.connect(self.load_input)

        top.addWidget(QLabel("Nguồn:"))
        top.addWidget(self.source_mode)
        top.addWidget(self.input_edit, 1)
        top.addWidget(browse)
        top.addWidget(process)
        layout.addLayout(top)

        split = QSplitter(Qt.Horizontal)
        self.table = QTableWidget(0, 6)
        self.table.setHorizontalHeaderLabels(
            ["Nguồn", "Tham chiếu", "Số HĐ", "Ngày HĐ", "Tổng thanh toán", "Kiểm tra"]
        )
        self.table.cellClicked.connect(self.show_invoice)
        self.preview = QTextEdit()
        self.preview.setReadOnly(True)
        split.addWidget(self.table)
        split.addWidget(self.preview)
        split.setSizes([640, 580])
        layout.addWidget(split, 1)

        controls = QHBoxLayout()
        self.scenario = QLineEdit("scenarios/smartpro_entry.json")
        scenario_btn = QPushButton("Chọn kịch bản")
        scenario_btn.clicked.connect(self.browse_scenario)
        self.dry = QCheckBox("Mô phỏng (không thao tác SmartPro)")
        self.dry.setChecked(True)
        self.live = QCheckBox("Cho phép thao tác thật")
        self.live.setChecked(False)
        run = QPushButton("Chạy hóa đơn đang chọn")
        run.clicked.connect(self.run_selected)
        scan = QPushButton("Kết nối / quét SmartPro")
        scan.clicked.connect(self.scan_controls)
        controls.addWidget(QLabel("Scenario:"))
        controls.addWidget(self.scenario, 1)
        controls.addWidget(scenario_btn)
        controls.addWidget(self.dry)
        controls.addWidget(self.live)
        controls.addWidget(run)
        controls.addWidget(scan)
        layout.addLayout(controls)

        self.log = QTextEdit()
        self.log.setReadOnly(True)
        self.log.setMaximumHeight(160)
        layout.addWidget(QLabel("Nhật ký"))
        layout.addWidget(self.log)
        self.statusBar().showMessage("Sẵn sàng. Chế độ mặc định là mô phỏng.")
        self.append_log(
            "Ứng dụng sẵn sàng. Hỗ trợ nguồn PDF (.zip/.pdf) và Excel (.xlsx). "
            "Mặc định giữ nguyên dry-run = true, allow_live = false."
        )

    def append_log(self, msg):
        self.log.append(msg)

    def on_source_mode_changed(self):
        mode = self.source_mode.currentData()
        if mode == "excel":
            self.input_edit.setPlaceholderText("Chọn file Excel (.xlsx) danh sách hóa đơn")
        else:
            self.input_edit.setPlaceholderText("Chọn file ZIP hoặc PDF chứa hóa đơn")

    def browse_input(self):
        options = QFileDialog.Option.DontUseNativeDialog
        mode = self.source_mode.currentData()
        if mode == "excel":
            caption = "Chọn file Excel"
            flt = "Excel (*.xlsx)"
        else:
            caption = "Chọn ZIP hoặc PDF"
            flt = "Hóa đơn PDF/ZIP (*.zip *.pdf)"
        path, _ = QFileDialog.getOpenFileName(self, caption, "", flt, options=options)
        if path:
            self.input_path = path
            self.input_edit.setText(path)

    def browse_scenario(self):
        path, _ = QFileDialog.getOpenFileName(self, "Chọn scenario", "scenarios", "JSON (*.json)")
        if path:
            self.scenario.setText(path)

    def load_input(self):
        path = self.input_edit.text().strip()
        if not path:
            QMessageBox.warning(self, "Thiếu file nguồn", "Hãy chọn file PDF (.zip/.pdf) hoặc Excel (.xlsx) trước.")
            return
        try:
            self.invoices = process_input(path, work_dir="data")
            duplicates = check_duplicates(self.invoices)
            self.table.setRowCount(len(self.invoices))
            for r, inv in enumerate(self.invoices):
                validation = inv.get("validation", {})
                status = "Hợp lệ" if validation.get("valid") else "Cần kiểm tra"
                if validation.get("valid") and validation.get("warnings"):
                    status = f"Hợp lệ ({len(validation['warnings'])} cảnh báo)"
                vals = [
                    inv.get("source_type", ""),
                    inv.get("source_ref", inv.get("source_file", "")),
                    inv.get("invoice_number", ""),
                    inv.get("invoice_date", ""),
                    inv.get("total", ""),
                    status,
                ]
                for c, val in enumerate(vals):
                    item = QTableWidgetItem(str(val))
                    if c == 5 and (validation.get("errors") or validation.get("warnings")):
                        tip_lines = validation.get("errors", []) + validation.get("warnings", [])
                        item.setToolTip("\n".join(tip_lines))
                    self.table.setItem(r, c, item)
            Path("data").mkdir(exist_ok=True)
            Path("data/invoices.json").write_text(
                json.dumps(self.invoices, ensure_ascii=False, indent=2),
                encoding="utf-8",
            )
            self.append_log(f"Đã đọc {len(self.invoices)} hóa đơn từ {path}. JSON: data/invoices.json")
            if duplicates:
                self.append_log(
                    f"CẢNH BÁO TRÙNG HÓA ĐƠN: phát hiện {len(duplicates)} dòng trùng key; "
                    "vui lòng kiểm tra trước khi chạy."
                )
        except Exception as exc:
            QMessageBox.critical(self, "Lỗi đọc dữ liệu", str(exc))

    def show_invoice(self, row, column):
        if 0 <= row < len(self.invoices):
            self.preview.setPlainText(json.dumps(self.invoices[row], ensure_ascii=False, indent=2))

    def run_selected(self):
        row = self.table.currentRow()
        if row < 0 or row >= len(self.invoices):
            QMessageBox.warning(self, "Chưa chọn", "Chọn một hóa đơn trong danh sách.")
            return
        inv = self.invoices[row]
        if not inv.get("validation", {}).get("valid"):
            QMessageBox.warning(self, "Dữ liệu chưa hợp lệ", "Hãy kiểm tra lỗi bắt buộc trước khi chạy.")
            return
        # Giữ nguyên cơ chế an toàn: dry_run chỉ tắt khi bỏ tick Mô phỏng VÀ tick Cho phép thao tác thật
        dry_run = self.dry.isChecked() or not self.live.isChecked()
        if not dry_run:
            answer = QMessageBox.warning(
                self,
                "Xác nhận thao tác thật",
                "Chương trình sẽ điều khiển SmartPro. Scenario phải được kiểm thử và có thể làm thay đổi dữ liệu kế toán. Tiếp tục?",
                QMessageBox.Yes | QMessageBox.No,
            )
            if answer != QMessageBox.Yes:
                return
        scenario = self.scenario.text().strip()
        try:
            from ..automation.runner import WorkflowRunner

            runner = WorkflowRunner(
                scenario,
                dry_run=dry_run,
                log_callback=self.signals.log.emit,
                stop_event=self.stop_event,
            )
            runner.run(inv)
        except Exception as exc:
            self.append_log(f"WORKFLOW ERROR: {exc}")

    def scan_controls(self):
        try:
            self.smartpro_connection = find_entry_dialog()
            info = self.smartpro_connection
            scan_result = scan_entry_controls(info, allow_uia_fallback=True)
            found = scan_result["controls"]
            Path("data").mkdir(exist_ok=True)
            output = {
                "window": info["title"],
                "pid": info["pid"],
                "handle": info["handle"],
                "class_name": info["class_name"],
                "backend": info.get("backend", "win32"),
                "scan_method": scan_result["method"],
                "window_rectangle": scan_result["window_rectangle"],
                "control_count": scan_result["count"],
                "controls": found,
            }
            Path("data/smartpro_controls_win32.json").write_text(
                json.dumps(output, ensure_ascii=False, indent=2), encoding="utf-8"
            )
            self.append_log(
                f"Đã kết nối {info['title']} | PID={info['pid']} | "
                f"HWND={info['handle']} | quét được {len(found)} control "
                f"(cách quét: {scan_result['method']}). "
                "Lưu data/smartpro_controls_win32.json"
            )
            self.statusBar().showMessage(f"SmartPro đã kết nối (PID {info['pid']})")
        except Exception as exc:
            self.smartpro_connection = None
            QMessageBox.warning(self, "Không kết nối được SmartPro", str(exc))
            self.append_log(f"SMARTPRO: {exc}")

    def on_finished(self):
        self.statusBar().showMessage("Hoàn tất")


def run_app():
    app = QApplication([])
    window = MainWindow()
    window.show()
    app.exec()
