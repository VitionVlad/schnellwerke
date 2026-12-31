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
	./shaders/spirv-cross shaders/frag --wgsl --output shaders/frag.wgsl
	./shaders/spirv-cross shaders/vert --wgsl --output shaders/vert.wgsl
	./shaders/spirv-cross shaders/shadow --wgsl --output shaders/shadow.wgsl
	./shaders/spirv-cross shaders/fdeffered --wgsl --output shaders/fdeffered.wgsl
	./shaders/spirv-cross shaders/vdeffered --wgsl --output shaders/vdeffered.wgsl
	./shaders/spirv-cross shaders/ftext --wgsl --output shaders/ftext.wgsl
	./shaders/spirv-cross shaders/fimg --wgsl --output shaders/fimg.wgsl
	./shaders/spirv-cross shaders/flight --wgsl --output shaders/flight.wgsl
	./shaders/spirv-cross shaders/fslight --wgsl --output shaders/fslight.wgsl
	./shaders/spirv-cross shaders/klight --wgsl --output shaders/klight.wgsl
	./shaders/spirv-cross shaders/ftext2 --wgsl --output shaders/ftext2.wgsl
	./shaders/spirv-cross shaders/fbg --wgsl --output shaders/fbg.wgsl
	./shaders/spirv-cross shaders/fimg2 --wgsl --output shaders/fimg2.wgsl
	./shaders/spirv-cross shaders/pbr --wgsl --output shaders/pbr.wgsl