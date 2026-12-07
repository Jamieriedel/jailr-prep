# Trägt die beiden Swift-Dateien aus ios-plugin/ ins von Capacitor erzeugte Xcode-Projekt ein
# (was in der Anleitung von Hand in Xcode passiert) und setzt SpikeViewController im Storyboard.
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

sb = 'ios/App/App/Base.lproj/Main.storyboard'
s = File.read(sb)
n = s.sub!(/customClass="CAPBridgeViewController" customModule="Capacitor"/, 'customClass="SpikeViewController" customModule="App" customModuleProvider="target"')
abort 'Bridge View Controller im Storyboard nicht gefunden' unless n || s.include?('SpikeViewController')
File.write(sb, s)
puts 'Storyboard: SpikeViewController'
