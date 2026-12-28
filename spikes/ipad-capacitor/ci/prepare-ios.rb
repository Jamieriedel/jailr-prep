# Trägt die beiden Swift-Dateien aus ios-plugin/ ins von Capacitor erzeugte Xcode-Projekt ein
# (was in der Anleitung von Hand in Xcode passiert) und setzt SpikeViewController als Bridge View Controller.
require 'xcodeproj'
require 'fileutils'

proj = Xcodeproj::Project.open('ios/App/App.xcodeproj')
target = proj.targets.find { |t| t.name == 'App' } or abort 'Target App fehlt'
group = proj.main_group.find_subpath('App', false) or abort 'Gruppe App fehlt'
Dir['ios-plugin/*.swift'].sort.each do |f|
  name = File.basename(f)
  FileUtils.cp(f, File.join('ios/App/App', name))
  next if group.files.any? { |r| r.path == name }
  target.add_file_references([group.new_reference(name)])
  puts "eingetragen: #{name}"
end
proj.save

# Capacitor 9 baut die App mit SwiftUI (CapacitorView.swift), ältere Vorlagen mit Main.storyboard.
view = 'ios/App/App/CapacitorView.swift'
sb = 'ios/App/App/Base.lproj/Main.storyboard'
if File.exist?(view)
  s = File.read(view)
  s.sub!(/^(\s*)CAPBridgeViewController\(\)\s*$/) { "#{$1}SpikeViewController()" } unless s.include?('SpikeViewController()')
  abort 'CAPBridgeViewController() in CapacitorView.swift nicht gefunden' unless s.include?('SpikeViewController()')
  File.write(view, s)
  puts 'CapacitorView: SpikeViewController'
elsif File.exist?(sb)
  s = File.read(sb)
  s.sub!(/customClass="CAPBridgeViewController" customModule="Capacitor"/, 'customClass="SpikeViewController" customModule="App" customModuleProvider="target"')
  abort 'Bridge View Controller im Storyboard nicht gefunden' unless s.include?('SpikeViewController')
  File.write(sb, s)
  puts 'Storyboard: SpikeViewController'
else
  abort 'Weder CapacitorView.swift noch Main.storyboard gefunden'
end
