-- Captura 360° no Roblox Studio: põe a câmera nas 6 direções de um cubo, a partir de um ponto do mapa, com o campo de
-- visão em 90°. Depois de cada direção, tire um print da área 3D (só ela, sem a interface do Studio) e salve com o nome
-- da direção: frente, direita, tras, esquerda, cima, baixo. O juntar-360.py junta os 6 numa imagem 360°.
--
-- Como usar (na barra de comandos do Studio, View > Command Bar):
--   1. Ande com a câmera até o ponto do mapa e vire para o que deve aparecer primeiro no site (a "frente").
--   2. Rode este arquivo inteiro uma vez: ele guarda esse ponto e essa direção (a câmera fica reta, sem inclinar).
--   3. Para cada direção, rode:  _G.Pano360("frente")   e tire o print. Depois "direita", "tras", "esquerda", "cima" e
--      "baixo". (Ou _G.Pano360(1) a _G.Pano360(6), na mesma ordem.)
--   4. Para voltar a câmera ao normal: _G.Pano360("fim").
-- Para outro ponto do mapa: mova a câmera e rode o arquivo inteiro de novo.

local cam = workspace.CurrentCamera
local ORDER = { "frente", "direita", "tras", "esquerda", "cima", "baixo" }
-- a câmera olha para -Z; direita = girar -90° em Y; cima = inclinar +90° em X (o alto do print fica para trás)
local TURN = {
	frente = CFrame.Angles(0, 0, 0),
	direita = CFrame.Angles(0, math.rad(-90), 0),
	tras = CFrame.Angles(0, math.rad(180), 0),
	esquerda = CFrame.Angles(0, math.rad(90), 0),
	cima = CFrame.Angles(math.rad(90), 0, 0),
	baixo = CFrame.Angles(math.rad(-90), 0, 0),
}

-- o ponto e a direção da frente: a câmera de agora, sem a inclinação (só para os lados)
local p = cam.CFrame.Position
local look = cam.CFrame.LookVector
local flat = Vector3.new(look.X, 0, look.Z)
if flat.Magnitude < 1e-3 then flat = Vector3.new(0, 0, -1) end
local base = CFrame.lookAt(p, p + flat.Unit)
local oldFov = cam.FieldOfView

_G.Pano360 = function(face)
	if typeof(face) == "number" then face = ORDER[face] end
	if face == "fim" then
		cam.FieldOfView = oldFov
		print("Captura 360: câmera de volta ao normal")
		return
	end
	local t = TURN[face]
	if not t then
		warn("Captura 360: use frente, direita, tras, esquerda, cima, baixo (ou 1 a 6)")
		return
	end
	cam.FieldOfView = 90
	cam.CFrame = base * t
	print(("Captura 360: %s pronta. Tire o print e salve como %s.png"):format(face, face))
end

print(("Captura 360: ponto guardado em (%.1f, %.1f, %.1f). Agora _G.Pano360(\"frente\")"):format(p.X, p.Y, p.Z))
