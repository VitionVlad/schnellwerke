sh:
	glslc shaders/shader.frag -o shaders/frag
	glslc shaders/shader.vert -o shaders/vert
	glslc shaders/shadow.vert -o shaders/shadow
	glslc shaders/deffered.frag -o shaders/fdeffered
	glslc shaders/deffered.vert -o shaders/vdeffered
	glslc shaders/text.frag -o shaders/ftext
	glslc shaders/image.frag -o shaders/fimg
	glslc shaders/light.frag -o shaders/flight
	glslc shaders/simplelight_shadowmaps.frag -o shaders/fslight
	glslc shaders/keinlight_3d.frag -o shaders/klight

cross:
	./shaders/spirv-cross shaders/frag --wgsl --fixup-clipspace --output shaders/frag.wgsl
	./shaders/spirv-cross shaders/vert --wgsl --fixup-clipspace --output shaders/vert.wgsl
	./shaders/spirv-cross shaders/shadow --wgsl --fixup-clipspace --output shaders/shadow.wgsl
	./shaders/spirv-cross shaders/fdeffered --wgsl --fixup-clipspace --output shaders/fdeffered.wgsl
	./shaders/spirv-cross shaders/vdeffered --wgsl --fixup-clipspace --output shaders/vdeffered.wgsl
	./shaders/spirv-cross shaders/ftext --wgsl --fixup-clipspace --output shaders/ftext.wgsl
	./shaders/spirv-cross shaders/fimg --wgsl --fixup-clipspace --output shaders/fimg.wgsl
	./shaders/spirv-cross shaders/flight --wgsl --fixup-clipspace --output shaders/flight.wgsl
	./shaders/spirv-cross shaders/fslight --wgsl --fixup-clipspace --output shaders/fslight.wgsl
	./shaders/spirv-cross shaders/klight --wgsl --fixup-clipspace --output shaders/klight.wgsl
	./shaders/spirv-cross shaders/ftext2 --wgsl --fixup-clipspace --output shaders/ftext2.wgsl
	./shaders/spirv-cross shaders/fbg --wgsl --fixup-clipspace --output shaders/fbg.wgsl
	./shaders/spirv-cross shaders/fimg2 --wgsl --fixup-clipspace --output shaders/fimg2.wgsl
	./shaders/spirv-cross shaders/pbr --wgsl --fixup-clipspace --output shaders/pbr.wgsl