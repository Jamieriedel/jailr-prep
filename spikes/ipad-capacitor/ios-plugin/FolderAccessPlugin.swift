// WAVR iPad-Spike (ADR-001): Ordner oder USB-Stick über die Dateien-App wählen, Zugriff dauerhaft merken, Dateien lesen.
// Eigener Code, nur Apple-APIs (UIDocumentPicker, Security-Scoped Bookmarks, FileHandle) und Capacitor (MIT).
// Ungetestet geschrieben (in der Cloud gibt es kein Xcode). Kompilierfehler bitte mit der genauen Meldung zurückmelden.
import Foundation
import UIKit
import UniformTypeIdentifiers
import Capacitor

@objc(FolderAccessPlugin)
public class FolderAccessPlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    public let identifier = "FolderAccessPlugin"
    public let jsName = "FolderAccess"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pickFolder", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "list", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stat", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "useAppFolder", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "writeResult", returnType: CAPPluginReturnPromise),
    ]

    private var root: URL?
    private var pending: CAPPluginCall?
    private let bookmarkKey = "jailr.folderBookmark"

    // Ordner wählen: öffnet die Dateien-App, der Stick steht dort unter „Orte“.
    @objc func pickFolder(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: [UTType.folder])
            picker.delegate = self
            picker.allowsMultipleSelection = false
            self.pending = call
            self.bridge?.viewController?.present(picker, animated: true)
        }
    }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let call = pending, let url = urls.first else { return }
        pending = nil
        guard url.startAccessingSecurityScopedResource() else { call.reject("Kein Zugriff auf den Ordner"); return }
        do {
            // Lesezeichen merken: damit kommt die App nach einem Neustart ohne neuen Dialog wieder an den Ordner
            let data = try url.bookmarkData(options: [], includingResourceValuesForKeys: nil, relativeTo: nil)
            UserDefaults.standard.set(data, forKey: bookmarkKey)
        } catch {
            call.reject("Lesezeichen fehlgeschlagen: \(error.localizedDescription)")
            return
        }
        root?.stopAccessingSecurityScopedResource()
        root = url
        call.resolve(["name": url.lastPathComponent])
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        pending?.reject("Abgebrochen", "ABORT")
        pending = nil
    }

    // Gemerkten Ordner wieder öffnen (nach Neustart der App, nach Ab- und Anstecken des Sticks).
    @objc func restore(_ call: CAPPluginCall) {
        guard let data = UserDefaults.standard.data(forKey: bookmarkKey) else { call.reject("Kein gemerkter Ordner"); return }
        var stale = false
        do {
            let url = try URL(resolvingBookmarkData: data, options: [], relativeTo: nil, bookmarkDataIsStale: &stale)
            guard url.startAccessingSecurityScopedResource() else { call.reject("Zugriff verweigert (Stick nicht angesteckt?)"); return }
            if stale, let fresh = try? url.bookmarkData(options: [], includingResourceValuesForKeys: nil, relativeTo: nil) {
                UserDefaults.standard.set(fresh, forKey: bookmarkKey)
            }
            root?.stopAccessingSecurityScopedResource()
            root = url
            call.resolve(["name": url.lastPathComponent, "stale": stale])
        } catch {
            call.reject("Lesezeichen ungültig: \(error.localizedDescription)")
        }
    }

    // Nur für den automatischen Test im Simulator (CI): Ordner in den eigenen Dokumenten der App statt Stick.
    // Ein echter Stick lässt sich im Simulator nicht anstecken, die Lesewege danach sind dieselben.
    @objc func useAppFolder(_ call: CAPPluginCall) {
        let name = call.getString("name") ?? ""
        if name.isEmpty || name.contains("/") || name.contains("..") { call.reject("Ungültiger Name"); return }
        guard let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else { call.reject("Keine Dokumente"); return }
        let url = docs.appendingPathComponent(name)
        var dir: ObjCBool = false
        guard FileManager.default.fileExists(atPath: url.path, isDirectory: &dir), dir.boolValue else { call.reject("Ordner fehlt: \(name)"); return }
        root?.stopAccessingSecurityScopedResource()
        root = url
        call.resolve(["name": name])
    }

    // Nur für den automatischen Test (CI): Ergebnistext nach Documents/spike-ergebnis.txt, das Testskript liest ihn von dort.
    @objc func writeResult(_ call: CAPPluginCall) {
        guard let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else { call.reject("Keine Dokumente"); return }
        do {
            try (call.getString("text") ?? "").write(to: docs.appendingPathComponent("spike-ergebnis.txt"), atomically: true, encoding: .utf8)
            call.resolve()
        } catch {
            call.reject("Schreiben fehlgeschlagen: \(error.localizedDescription)")
        }
    }

    // Pfad relativ zum gewählten Ordner, nie darüber hinaus.
    private func target(_ call: CAPPluginCall) -> URL? {
        guard let root = root else { call.reject("Kein Ordner gewählt"); return nil }
        let parts = (call.getString("path") ?? "").split(separator: "/").map(String.init)
        if parts.contains("..") { call.reject("Pfad außerhalb des Ordners"); return nil }
        return parts.reduce(root) { $0.appendingPathComponent($1) }
    }

    @objc func list(_ call: CAPPluginCall) {
        guard let url = target(call) else { return }
        do {
            let keys: [URLResourceKey] = [.isDirectoryKey, .fileSizeKey]
            let items = try FileManager.default.contentsOfDirectory(at: url, includingPropertiesForKeys: keys, options: [])
            let entries: [[String: Any]] = items.map { u in
                let v = try? u.resourceValues(forKeys: Set(keys))
                return ["name": u.lastPathComponent, "dir": v?.isDirectory ?? false, "size": v?.fileSize ?? 0]
            }
            call.resolve(["entries": entries])
        } catch {
            call.reject("Ordner nicht lesbar: \(error.localizedDescription)")
        }
    }

    @objc func stat(_ call: CAPPluginCall) {
        guard let url = target(call) else { return }
        do {
            let a = try FileManager.default.attributesOfItem(atPath: url.path)
            let size = (a[.size] as? NSNumber)?.intValue ?? 0
            let dir = (a[.type] as? FileAttributeType) == .typeDirectory
            call.resolve(["size": size, "dir": dir])
        } catch {
            call.reject("Nicht gefunden: \(error.localizedDescription)", "NOT_FOUND")
        }
    }

    // Liest einen Ausschnitt (offset, length) oder die ganze Datei, Ergebnis als Base64.
    @objc func readFile(_ call: CAPPluginCall) {
        guard let url = target(call) else { return }
        let offset = UInt64(max(0, call.getInt("offset") ?? 0))
        let length = call.getInt("length") ?? -1
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                let h = try FileHandle(forReadingFrom: url)
                defer { try? h.close() }
                try h.seek(toOffset: offset)
                var data = Data()
                if length < 0 {
                    data = (try h.readToEnd()) ?? Data()
                } else {
                    data = (try h.read(upToCount: length)) ?? Data()
                }
                call.resolve(["data": data.base64EncodedString(), "length": data.count])
            } catch {
                call.reject("Datei nicht lesbar: \(error.localizedDescription)")
            }
        }
    }
}
