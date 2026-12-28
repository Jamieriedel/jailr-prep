// Meldet das Plugin bei Capacitor an. In Xcode im Main.storyboard als Klasse des Bridge View Controllers eintragen (Anleitung: README.md).
import UIKit
import Capacitor

class SpikeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(FolderAccessPlugin())
    }
}
